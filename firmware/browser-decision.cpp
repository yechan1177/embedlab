#include "decision.h"

// The virtual board supplies already decoded sensor values. This adapter
// exposes the existing policy to JavaScript without an Arduino runtime.
extern "C" int board_decision(float distance, float sound, float temperature,
                             int tof, int mic, int environment, int fresh, int person) {
  return static_cast<int>(evaluateRisk({distance, sound, temperature, tof != 0,
      mic != 0, environment != 0, fresh != 0, person != 0}));
}
