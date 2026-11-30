#!/bin/sh
set -eu

for topic in parkpredict.interaction-events.v1 parkpredict.interaction-events.v1.DLT; do
  /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:29092 --create --if-not-exists \
    --topic "$topic" --partitions 3 --replication-factor 1 \
    --config retention.ms=604800000 --config retention.bytes=67108864 \
    --config segment.bytes=8388608 --config segment.ms=3600000 --config max.message.bytes=16384
done
