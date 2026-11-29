// SystemC system-level behavioral sketch; no pin mapping or timing proof.
#include <systemc>
using namespace sc_core;
using namespace sc_dt;

SC_MODULE(RiskController) {
  sc_in<bool> tof_valid, camera_fresh, camera_person;
  sc_in<sc_uint<12>> distance_cm;
  sc_in<bool> sound_high, temperature_high;
  sc_out<sc_uint<3>> risk_state; // 0 normal, 1 degraded, 2 warning, 3 danger, 4 fault

  void evaluate() {
    sc_uint<3> next = 0;
    if (!tof_valid.read()) next = 4;
    else if (distance_cm.read() <= 100) next = 3;
    else if (distance_cm.read() <= 250 ||
             (camera_fresh.read() && camera_person.read() && distance_cm.read() <= 400) ||
             sound_high.read() || temperature_high.read()) next = 2;
    else if (!camera_fresh.read()) next = 1;
    risk_state.write(next);
  }

  SC_CTOR(RiskController) {
    SC_METHOD(evaluate);
    sensitive << tof_valid << camera_fresh << camera_person
              << distance_cm << sound_high << temperature_high;
  }
};
