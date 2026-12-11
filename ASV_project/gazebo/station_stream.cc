#include <gz/transport/Node.hh>
#include <gz/msgs/image.pb.h>
#include <gz/msgs/pose.pb.h>
#include <gz/msgs/pose_v.pb.h>
#include <gz/msgs/boolean.pb.h>
#include <gz/math/Quaternion.hh>
#include <iostream>
#include <cmath>
#include <chrono>
#include <fstream>
#include <filesystem>
#include <cstdlib>
#include <algorithm>
#include <atomic>
namespace fs=std::filesystem;
const fs::path root(std::getenv("ASV_STATION_DIR"));
std::atomic<double> cameraZ{0};
void frame(const gz::msgs::Image &im){
 if(im.data().size()!=960*540*3) return;
 auto pixels=im.data();
 // A depth-dependent blue cast complements the seabed and underside geometry.
 double t=std::clamp(-cameraZ.load()/3.,0.,1.);
 if(t>0) for(size_t i=0;i<pixels.size();i+=3){
   auto c=reinterpret_cast<unsigned char*>(&pixels[i]);
   c[0]=c[0]*(1-.53*t)+3*t;
   c[1]=c[1]*(1-.18*t)+29*t;
   c[2]=c[2]*(1-.09*t)+44*t;
 }
 std::cout.write(pixels.data(),pixels.size()).flush();
}
void poses(const gz::msgs::Pose_V &all){
 static auto last=std::chrono::steady_clock::now();
 auto now=std::chrono::steady_clock::now();
 if(now-last<std::chrono::milliseconds(160))return;
 for(const auto &p:all.pose()){
  if(p.name()!="surfaced_submarine" && p.name()!="sailboat")continue;
  last=now;
  auto base=p.name();
  const auto &v=p.position();
  std::ofstream(root/(base+".tmp"))<<v.x()<<" "<<v.y()<<" "<<v.z()<<std::endl;
  std::error_code ec;fs::rename(root/(base+".tmp"),root/(base+".txt"),ec);
 }
}
int main(){
 gz::transport::Node n;
 n.Subscribe("/shore_view",frame);
 n.Subscribe("/world/asv_demo/pose/info",poses);
 auto move=[&](const char* name,double x,double y,double z,double pitch,double yaw){
  gz::msgs::Pose msg;msg.set_name(name);
  auto v=msg.mutable_position();v->set_x(x);v->set_y(y);v->set_z(z);
  gz::math::Quaterniond q(0,pitch,yaw);auto o=msg.mutable_orientation();
  o->set_w(q.W());o->set_x(q.X());o->set_y(q.Y());o->set_z(q.Z());
  gz::msgs::Boolean rep;bool ok=false;
  return n.Request("/world/asv_demo/set_pose",msg,350,rep,ok)&&ok&&rep.data();
 };
 double x,y,z,p,r,depth,angle,u,v,h,a,b,c;
 while(std::cin>>x>>y>>z>>p>>r>>depth>>angle>>u>>v>>h>>a>>b>>c){
   move("surfaced_submarine",u,v,-std::clamp(depth,.55,15.),angle,h);
   move("sailboat",a,b,0,0,c);
   if(move("shore_camera",x,y,z,p,r))cameraZ=z;
 }
}
