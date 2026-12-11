#!/bin/bash
set -eu
cd /www/marinesim/nav
docker run -d --name marine-ros-nav --network none --restart unless-stopped --cpus=.65 --memory=384m --pids-limit=90 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=48m --user 10045:10045 -e HOME=/tmp -e ROS_AUTOMATIC_DISCOVERY_RANGE=LOCALHOST -e ROS_DOMAIN_ID=93 -v "$PWD/src:/app:ro" -v "$PWD/ipc:/ipc" ros:jazzy-ros-core@sha256:7b9ccba83ab1c6128fb4c168b6ec4a46f805b509f3169fc1bc3d3b3087be7d77 python3 -B /app/ros_nav.py
