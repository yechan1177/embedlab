/* SpecC behavioral specification. Port binding follows the SpecC LRM.
   A SpecC compiler/toolchain has not been run for this file. */
behavior Acquire(in unsigned int source, out unsigned int sample) {
  void main(void) { sample = source; }
};

behavior Decide(in bool tof_valid,
                in unsigned int distance,
                in bool vision_fresh,
                in bool person,
                in bool sound_high,
                in bool temperature_high,
                out unsigned int state) {
  void main(void) {
    if (!tof_valid) state = 4;              // FAULT
    else if (distance <= 100) state = 3;    // DANGER
    else if (distance <= 250 ||
             (vision_fresh && person && distance <= 400) ||
             sound_high || temperature_high) state = 2; // WARNING
    else if (!vision_fresh) state = 1;      // DEGRADED
    else state = 0;                         // NORMAL
  }
};

behavior RiskPipeline(in bool tof_valid,
                      in unsigned int distance_cm,
                      in bool vision_fresh,
                      in bool person,
                      in bool sound_high,
                      in bool temperature_high,
                      out unsigned int risk) {
  unsigned int sampled_distance;
  Acquire acquire(distance_cm, sampled_distance);
  Decide decide(tof_valid, sampled_distance, vision_fresh, person,
                sound_high, temperature_high, risk);

  void main(void) {
    acquire.main();
    decide.main();
  }
};
