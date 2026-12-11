#include <gz/transport/Node.hh>
#include <gz/msgs/image.pb.h>
#include <gz/msgs/pose.pb.h>
#include <gz/msgs/boolean.pb.h>
#include <gz/math/Quaternion.hh>
#include <iostream>
void frame(const gz::msgs::Image &im){
 if(im.data().size()==960*540*3) std::cout.write(im.data().data(),im.data().size()).flush();
}
int main(){
 gz::transport::Node n;
 n.Subscribe("/shore_view",frame);
 double x,y,z,p,r;
 while(std::cin>>x>>y>>z>>p>>r){
 gz::msgs::Pose msg;msg.set_name("shore_camera");
 auto v=msg.mutable_position();v->set_x(x);v->set_y(y);v->set_z(z);
 gz::math::Quaterniond q(0,p,r);auto o=msg.mutable_orientation();
 o->set_w(q.W());o->set_x(q.X());o->set_y(q.Y());o->set_z(q.Z());
 gz::msgs::Boolean rep;bool ok=false;
 n.Request("/world/asv_demo/set_pose",msg,500,rep,ok);
 }}
