#include <gz/transport/Node.hh>
#include <gz/msgs/boolean.pb.h>
#include <gz/msgs/entity_factory.pb.h>
#include <gz/msgs/entity.pb.h>
#include <gz/msgs/pose_v.pb.h>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>

namespace {
std::mutex output;
const std::string world="/world/asv_demo/";
std::string kind(const std::string &name){
  if(name=="GoalBeaconWest" || name=="GoalBeaconEast")return name;
  if(name=="asv"||name=="sailboat"||name=="surfaced_submarine"||name=="uvdms")return name;
  for(const std::string stem:{"Reef","Buoy","IslandA","IslandB","IslandC",
      "ShipYacht","ShipAsv","ShipSail","ShipSub","ShipRobot"})
    if(name.rfind(stem,0)==0 && name.size()<=stem.size()+4 &&
       name.find_first_not_of("0123456789",stem.size())==std::string::npos)return stem;
  return "";
}
void poses(const gz::msgs::Pose_V &msg){
  using namespace std::chrono;
  static auto next=steady_clock::now();
  const auto now=steady_clock::now();
  if(now<next)return;
  std::ostringstream line;
  line<<"snapshot"<<std::setprecision(12);
  bool full=false;
  for(const auto &p:msg.pose()){
    if(p.name()=="asv")full=true;
    if(kind(p.name()).empty())continue;
    line<<" "<<p.name()<<" "<<p.position().x()<<" "<<p.position().y();
  }
  if(!full)return;
  next=now+milliseconds(100);
  std::lock_guard lock(output);
  std::cout<<line.str()<<std::endl;
}
}
int main(){
  gz::transport::Node node;
  node.Subscribe(world+"pose/info",poses);
  auto request=[&](const std::string &service,const auto &req,unsigned timeout){
    gz::msgs::Boolean rep;
    bool ok=false;
    return node.Request(world+service,req,timeout,rep,ok)&&ok&&rep.data();
  };
  auto reset=node.Advertise<gz::msgs::Pose>("/marine/reset_asv");
  std::string op,name;
  double x,y,z,yaw,pitch;
  while(std::cin>>op>>name>>x>>y>>z>>yaw>>pitch){
    bool vessel=name=="surfaced_submarine" || name=="sailboat" || name=="uvdms";
    if(!vessel && kind(name).empty())continue;
    gz::msgs::Pose pose;
    pose.set_name(name);
    auto p=pose.mutable_position();
    p->set_x(x);p->set_y(y);p->set_z(z);
    auto q=pose.mutable_orientation();
    q->set_w(cos(yaw/2)*cos(pitch/2));q->set_x(-sin(yaw/2)*sin(pitch/2));
    q->set_y(cos(yaw/2)*sin(pitch/2));q->set_z(sin(yaw/2)*cos(pitch/2));
    bool result=false;
    if(name=="asv"){
      if(op=="move")result=reset.Publish(pose);
    }else if(op=="move"){
      result=request("set_pose",pose,vessel?100:1200);
    }else if(op=="add"){
      std::ifstream file(std::string(std::getenv("ASV_STATION_DIR"))+"/templates/"+kind(name)+".sdf");
      std::ostringstream xml;xml<<file.rdbuf();
      gz::msgs::EntityFactory req;
      req.set_name(name);req.set_sdf(xml.str());req.set_allow_renaming(false);
      *req.mutable_pose()=pose;
      result=!xml.str().empty()&&request("create",req,2000);
    }else if(op=="delete"){
      gz::msgs::Entity req;
      req.set_name(name);req.set_type(gz::msgs::Entity::MODEL);
      result=request("remove",req,1500);
    }
    if(!result && (!vessel||op!="move")){
      std::lock_guard lock(output);
      std::cout<<"failed "<<name<<std::endl;
    }
  }
}
