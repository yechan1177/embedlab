// Conceptual RTL: threshold comparators and sensor validation are upstream.
// state: 00 NORMAL, 01 DEGRADED, 10 WARNING, 11 DANGER/FAULT
module alarm_logic (
  input  wire tof_valid,
  input  wire critical_distance,
  input  wire warning_condition,
  input  wire auxiliary_stale,
  output reg  [1:0] state,
  output reg        red_led,
  output reg        amber_led,
  output reg        green_led,
  output reg        buzzer_enable,
  output reg        fault_flag
);
  always @* begin
    state = 2'b00;
    red_led = 1'b0;
    amber_led = 1'b0;
    green_led = 1'b0;
    buzzer_enable = 1'b0;
    fault_flag = 1'b0;
    if (!tof_valid) begin
      state = 2'b11;
      red_led = 1'b1;
      fault_flag = 1'b1;
    end else if (critical_distance) begin
      state = 2'b11;
      red_led = 1'b1;
      buzzer_enable = 1'b1;
    end else if (warning_condition) begin
      state = 2'b10;
      amber_led = 1'b1;
      buzzer_enable = 1'b1;
    end else if (auxiliary_stale) begin
      state = 2'b01;
      amber_led = 1'b1;
    end else begin
      green_led = 1'b1;
    end
  end
endmodule
