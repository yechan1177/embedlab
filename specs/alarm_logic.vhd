-- Conceptual RTL: comparators and input validation are upstream.
library ieee;
use ieee.std_logic_1164.all;

entity alarm_logic is
  port (
    tof_valid, critical_distance, warning_condition, auxiliary_stale : in std_logic;
    state : out std_logic_vector(1 downto 0);
    red_led, amber_led, green_led, buzzer_enable, fault_flag : out std_logic
  );
end entity;

architecture rtl of alarm_logic is
begin
  process (tof_valid, critical_distance, warning_condition, auxiliary_stale)
  begin
    state <= "00";
    red_led <= '0'; amber_led <= '0'; green_led <= '0';
    buzzer_enable <= '0'; fault_flag <= '0';
    if tof_valid = '0' then
      state <= "11"; red_led <= '1'; fault_flag <= '1';
    elsif critical_distance = '1' then
      state <= "11"; red_led <= '1'; buzzer_enable <= '1';
    elsif warning_condition = '1' then
      state <= "10"; amber_led <= '1'; buzzer_enable <= '1';
    elsif auxiliary_stale = '1' then
      state <= "01"; amber_led <= '1';
    else
      green_led <= '1';
    end if;
  end process;
end architecture;
