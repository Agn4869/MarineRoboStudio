#include <gz/transport/Node.hh>
#include <gz/msgs/boolean.pb.h>
#include <gz/msgs/pose_v.pb.h>
#include <chrono>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <string>
#include <cmath>

std::mutex output;
void poses(const gz::msgs::Pose_V &msg) {
  using namespace std::chrono;
  static auto next=steady_clock::now();
  const auto now=steady_clock::now();
  if (now<next) return;
  for (const auto &p:msg.pose()) {
    if (p.name()!="Reef") continue;
    next=now+milliseconds(100);
    std::lock_guard lock(output);
    std::cout<<"pose "<<std::setprecision(12)<<p.position().x()<<" "
             <<p.position().y()<<std::endl;
    break;
  }
}
int main() {
  gz::transport::Node node;
  node.Subscribe("/world/asv_demo/pose/info",poses);
  double x,y;
  while(std::cin>>x>>y) {
    if(!(std::abs(x)<=265 && std::abs(y)<=255))continue;
    gz::msgs::Pose req;
    req.set_name("Reef");
    req.mutable_position()->set_x(x);
    req.mutable_position()->set_y(y);
    req.mutable_orientation()->set_w(1);
    gz::msgs::Boolean rep;
    bool ok=false;
    if(!node.Request("/world/asv_demo/set_pose",req,1200,rep,ok)||!ok||!rep.data()){
      std::lock_guard lock(output);
      std::cout<<"failed"<<std::endl;
    }
  }
}
