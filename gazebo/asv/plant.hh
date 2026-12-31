#pragma once

#include <algorithm>
#include <cmath>
#include <numbers>

namespace asv
{
// Exported MRDF coefficients and the current course's maneuvering overrides.
// This is a 3-DOF reconstruction, not execution of the Sysplorer model.
struct Plant
{
  double east, north, heading, u, v = 0, r = 0;
};

struct Command
{
  double force = 0, rudder = 0;
};

struct Coefficients
{
  double izz = 25, yRudder = -2.8, nRudder = 1.45, nur = -3.5, nrr = -18.8;
};

inline Plant derivative(const Plant &s, Command c, const Coefficients &a)
{
  constexpr double surgeMass = 30.51 + 0.93, swayMass = 30.51 + 35.5;
  constexpr double swayYawMass = -1.93;
  const double yawMass = a.izz + 4.88;
  const double det = swayMass * yawMass - swayYawMass * swayYawMass;
  const double u2 = s.u * std::abs(s.u), v2 = s.v * std::abs(s.v);
  const double r2 = s.r * std::abs(s.r);
  // A negative request damps surge to zero, not into sustained reverse.
  const double force = c.force < 0 ? std::clamp(-160 * s.u, c.force, -c.force) : c.force;
  const double x = force - 1.62*u2 + 35.5*s.v*s.r - 1.93*s.r*s.r;
  const double y = -131*v2 + 0.632*r2 + 5.22*s.u*s.r - 28.6*s.u*s.v + a.yRudder*u2*c.rudder;
  const double n = -3.18*v2 + a.nrr*r2 + a.nur*s.u*s.r - 2.4*s.u*s.v + a.nRudder*u2*c.rudder;
  const double sinH = std::sin(s.heading), cosH = std::cos(s.heading);
  return {s.u*sinH + s.v*cosH, s.u*cosH - s.v*sinH, s.r, x/surgeMass,
          (yawMass*y - swayYawMass*n)/det, (swayMass*n - swayYawMass*y)/det};
}

inline Plant add(const Plant &s, const Plant &d, double h)
{
  return {s.east+h*d.east, s.north+h*d.north, s.heading+h*d.heading,
          s.u+h*d.u, s.v+h*d.v, s.r+h*d.r};
}

inline Plant step(const Plant &s, Command c, const Coefficients &a, double dt)
{
  const auto k1 = derivative(s, c, a);
  const auto k2 = derivative(add(s, k1, dt/2), c, a);
  const auto k3 = derivative(add(s, k2, dt/2), c, a);
  const auto k4 = derivative(add(s, k3, dt), c, a);
  auto next = add(add(add(add(s, k1, dt/6), k2, dt/3), k3, dt/3), k4, dt/6);
  next.heading = std::remainder(next.heading, 2 * std::numbers::pi);
  return next;
}
}
