#include "plant.hh"

#include <chrono>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <fstream>
#include <iomanip>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

#include <gz/msgs/laserscan.pb.h>
#include <gz/msgs/pose.pb.h>
#include <gz/plugin/Register.hh>
#include <gz/sim/Model.hh>
#include <gz/sim/System.hh>
#include <gz/sim/components/Name.hh>
#include <gz/sim/components/ParentEntity.hh>
#include <gz/sim/Util.hh>
#include <gz/transport/Node.hh>
#include <sdf/Element.hh>

namespace asv
{
namespace
{
struct Observation
{
  int64_t ns;
  double east, north, z, yaw, surge, sway, yawRate;
  double azimuth, azimuthStep, elevation, elevationStep, minRange, maxRange;
  uint32_t width, height;
};
struct Reply { int64_t ns; double force, rudder; };
static_assert(sizeof(Observation) == 120 && sizeof(Reply) == 24);
// GUI rendering can delay the ROS planner while Gazebo simulation time advances.
constexpr int64_t watchdogNs = 2'000'000'000;

int64_t nanoseconds(std::chrono::steady_clock::duration t)
{
  return std::chrono::duration_cast<std::chrono::nanoseconds>(t).count();
}

sockaddr_un address(const std::string &path)
{
  sockaddr_un addr{};
  addr.sun_family = AF_UNIX;
  if (path.size() >= sizeof(addr.sun_path))
    throw std::runtime_error("ASV socket path exceeds AF_UNIX limit");
  std::memcpy(addr.sun_path, path.c_str(), path.size() + 1);
  return addr;
}
}

class PlantSystem final : public gz::sim::System,
    public gz::sim::ISystemConfigure, public gz::sim::ISystemPreUpdate,
    public gz::sim::ISystemPostUpdate
{
public:
  ~PlantSystem() override
  {
    if (resetEnabled) node.Unsubscribe("/marine/reset_asv");
    node.Unsubscribe("/asv/lidar");
    if (fd >= 0) close(fd);
  }

  void Configure(const gz::sim::Entity &entity, const std::shared_ptr<const sdf::Element> &params,
                 gz::sim::EntityComponentManager &ecm, gz::sim::EventManager &) override
  {
    const char *dir = std::getenv("ASV_SOCKET_DIR");
    if (!dir) throw std::runtime_error("Launch the ASV world with run.sh (ASV_SOCKET_DIR missing)");
    model = gz::sim::Model(entity);
    const auto lidar = ecm.EntityByComponents(gz::sim::components::ParentEntity(model.LinkByName(ecm, "base_link")),
                                             gz::sim::components::Name("lidar"));
    if (lidar == gz::sim::kNullEntity) throw std::runtime_error("Missing base_link::lidar");
    lidarEntity = lidar;
    const auto initial = gz::sim::worldPose(entity, ecm);
    planeZ = initial.Pos().Z();
    initialYaw = initial.Rot().Yaw();
    state = {initial.Pos().X(), initial.Pos().Y(), std::numbers::pi / 2 - initial.Rot().Yaw(),
             params->Get<double>("initial_surge", 0.4).first};
    coeff = {params->Get<double>("Izz", 25).first, params->Get<double>("Yuudelta", -2.8).first,
             params->Get<double>("Nuudelta", 1.45).first, params->Get<double>("Nur", -3.5).first,
             params->Get<double>("Nrr", -18.8).first};
    trajectory.open(std::string(dir) + "/trajectory.jsonl");
    if (!trajectory) throw std::runtime_error("Cannot open Gazebo trajectory trace");
    trajectory << std::setprecision(16)
               << "{\"kind\":\"run_start\",\"solver\":\"gazebo_planar_3dof_reconstruction\",\"sim_time_s\":0}\n";
    RecordPose(0, initial);
    const auto cmdAddr = address(std::string(dir) + "/command");
    rx = address(std::string(dir) + "/scan");
    fd = socket(AF_UNIX, SOCK_DGRAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if (fd < 0 || bind(fd, reinterpret_cast<const sockaddr *>(&cmdAddr), sizeof(cmdAddr)) != 0)
      throw std::runtime_error("Cannot bind ASV command socket");
    if (!node.Subscribe("/asv/lidar", &PlantSystem::OnScan, this))
      throw std::runtime_error("Cannot subscribe to Gazebo /asv/lidar");
    const char *key = std::getenv("MARINE_KEY");
    resetEnabled = key && *key;
    if (resetEnabled && !node.Subscribe("/marine/reset_asv", &PlantSystem::OnReset, this))
      throw std::runtime_error("Cannot subscribe to Gazebo /marine/reset_asv");
  }

  void PreUpdate(const gz::sim::UpdateInfo &info, gz::sim::EntityComponentManager &ecm) override
  {
    if (info.paused || fd < 0) return;
    const auto now = nanoseconds(info.simTime);
    if (resetEnabled)
    {
      std::lock_guard lock(mutex);
      if (pendingReset)
      {
        state = *pendingReset;
        pendingReset.reset();
        history.clear();
        command = {};
        // Reject queued replies and delayed commands from pre-reset scans.
        commandTime = now;
        resetTime = now;
      }
    }
    Reply reply{};
    while (recv(fd, &reply, sizeof(reply), MSG_TRUNC) == sizeof(reply))
    {
      if (reply.ns <= commandTime || reply.ns > now || now-reply.ns > watchdogNs ||
          !std::isfinite(reply.force) || !std::isfinite(reply.rudder) ||
          std::abs(reply.force) > 60 || std::abs(reply.rudder) > std::numbers::pi / 6 + 1e-9)
        continue;
      commandTime = reply.ns;
      command = {reply.force, reply.rudder};
    }
    if (commandTime < 0) return;
    const double dt = std::chrono::duration<double>(info.dt).count();
    if (dt <= 0) return;
    state = step(state, now-commandTime <= watchdogNs ? command : Command{-60, 0}, coeff, dt);
    model.SetWorldPoseCmd(ecm, {state.east, state.north, planeZ, 0, 0, std::numbers::pi/2 - state.heading});
  }

  void PostUpdate(const gz::sim::UpdateInfo &info, const gz::sim::EntityComponentManager &ecm) override
  {
    if (info.paused) return;
    const auto ns = nanoseconds(info.simTime);
    const auto pose = gz::sim::worldPose(lidarEntity, ecm);
    if (ns - lastPoseNs >= 100'000'000) RecordPose(ns, pose);
    std::lock_guard lock(mutex);
    // Gazebo may apply a pose command after the reset iteration's sensor pass.
    if (ns <= resetTime) return;
    history.push_back({ns, pose, state.u, -state.v, -state.r});
    while (history.front().ns < ns - 5*watchdogNs) history.pop_front();
  }

private:
  void OnReset(const gz::msgs::Pose &pose)
  {
    if ((!pose.name().empty() && pose.name() != "asv") || !pose.has_position()) return;
    const double x = pose.position().x(), y = pose.position().y();
    if (!std::isfinite(x) || !std::isfinite(y)) return;
    double yaw = initialYaw;
    if (pose.has_orientation())
    {
      const auto &q = pose.orientation();
      const double norm = q.w()*q.w() + q.x()*q.x() + q.y()*q.y() + q.z()*q.z();
      if (!std::isfinite(norm)) return;
      if (norm > 1e-12)
        yaw = std::atan2(2*(q.w()*q.z()+q.x()*q.y()), norm-2*(q.y()*q.y()+q.z()*q.z()));
    }
    // Transport callbacks never write the ECM or the running integrator.
    std::lock_guard lock(mutex);
    pendingReset = Plant{x, y, std::numbers::pi/2 - yaw, 0., 0., 0.};
  }

  void RecordPose(int64_t ns, const gz::math::Pose3d &pose)
  {
    trajectory << "{\"kind\":\"sample\",\"sim_time_s\":" << ns / 1e9
               << ",\"east_m\":" << pose.Pos().X()
               << ",\"north_m\":" << pose.Pos().Y() << '}' << std::endl;
    lastPoseNs = ns;
  }

  void OnScan(const gz::msgs::LaserScan &scan)
  {
    if (!scan.has_header() || !scan.header().has_stamp() ||
        scan.count() * scan.vertical_count() != static_cast<unsigned>(scan.ranges_size())) return;
    const auto &stamp = scan.header().stamp();
    const auto ns = stamp.sec() * 1'000'000'000LL + stamp.nsec();
    Observation obs{ns, 0, 0, 0, 0, 0, 0, 0,
                    scan.angle_min(), scan.angle_step(), scan.vertical_angle_min(),
                    scan.vertical_angle_step(), scan.range_min(), scan.range_max(),
                    scan.count(), scan.vertical_count()};
    {
      std::lock_guard lock(mutex);
      if (history.empty() || ns < history.front().ns) return;
      const auto it = std::lower_bound(history.begin(), history.end(), ns,
                                       [](const Velocity &v, int64_t t) { return v.ns < t; });
      if (it == history.end() || it->ns != ns) return;
      obs.east = it->pose.Pos().X();
      obs.north = it->pose.Pos().Y();
      obs.z = it->pose.Pos().Z();
      obs.yaw = it->pose.Rot().Yaw();
      obs.surge = it->u;
      obs.sway = it->v;
      obs.yawRate = it->r;
    }
    ranges.assign(scan.ranges().begin(), scan.ranges().end());
    iovec blocks[]{{&obs, sizeof(obs)}, {ranges.data(), ranges.size()*sizeof(float)}};
    msghdr msg{};
    msg.msg_name = &rx;
    msg.msg_namelen = sizeof(rx);
    msg.msg_iov = blocks;
    msg.msg_iovlen = 2;
    sendmsg(fd, &msg, MSG_DONTWAIT);
  }

  struct Velocity { int64_t ns; gz::math::Pose3d pose; double u, v, r; };
  int fd = -1;
  sockaddr_un rx{};
  gz::sim::Model model;
  gz::sim::Entity lidarEntity = gz::sim::kNullEntity;
  double planeZ = 0;
  double initialYaw = 0;
  bool resetEnabled = false;
  std::optional<Plant> pendingReset;
  int64_t resetTime = -1;
  Plant state{};
  Coefficients coeff{};
  Command command;
  int64_t commandTime = -1;
  int64_t lastPoseNs = 0;
  std::ofstream trajectory;
  std::mutex mutex;
  std::deque<Velocity> history;
  std::vector<float> ranges;
  gz::transport::Node node;
};
}

GZ_ADD_PLUGIN(asv::PlantSystem, gz::sim::System, gz::sim::ISystemConfigure,
              gz::sim::ISystemPreUpdate, gz::sim::ISystemPostUpdate)
