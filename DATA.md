# Data guide: Autonomous Greenhouse Challenge, 2nd edition (2019/20)

Source: Hemming, de Zwart, Elings, Petropoulou, Righini (2020), 4TU.ResearchData,
doi 10.4121/uuid:88d22c60-21b3-4ea8-90db-20249a5be2a7. Licence CC0.

Cherry tomato (cv. Axiany) in 6 high-tech glasshouse compartments in Bleiswijk (NL).
Five compartments run by AI teams; "Reference" run by Dutch commercial growers.
Transplanted 16 Dec 2019, teams in control from 20 Dec 2019, harvest 13 Feb - 29 May 2020
(Hemming et al., Sensors 2020, 20, 6430).

NOTE: this file list comes from a third-party audit of the archive, not the archive
itself. Verify against ReadMe.pdf.

## Folders
AICU/ Automatoes/ Digilog/ IUACAAS/ TheAutomators/ Reference/ (7 files each)
Weather/Weather.csv, ReadMe.pdf, Economics.pdf
ReadMe.pdf does NOT list compartment numbers. Use team names only in the UI.

## Files per compartment
- GreenhouseClimate.csv: 47,809 rows, 5 min, 16 Dec 2019 - 30 May 2020. Climate vs setpoints, irrigation, drain EC/pH, CO2, screens, lights.
- GrodanSens.csv: 47,809 rows, 5 min, ~5% missing. Slab EC, slab water content, slab temp (2 slabs).
  ReadMe: data ends 26 May 2020, so 27-29 May are blank. Slab-based cards must stop at 26 May.
- Resources.csv: 166 rows, daily. Heat, electricity (high/low), CO2, irrigation, drain.
- Production.csv: ~23 rows, every 3-5 days from mid Feb. Class A/B kg and fruit counts.
- CropParameters.csv: 23 rows, weekly. Stem elongation (cm/wk), stem thickness (mm), cumulative trusses, stem & plant density.
- LabAnalysis.csv: 10 rows, ~every 2 weeks. Nutrient analysis of irrigation and drain water.
- TomQuality.csv: 8 rows, ~every 2 weeks. Flavour, Brix (TSS), acid, juice %, bite, weight, dry matter.

Timestamps (%time / %Time) are Excel serial dates (days since 1899-12-30).
ReadMe.pdf gives no timezone - treat the serials as naive local time. The glasshouse
is in Bleiswijk (NL), so probably CET/CEST, but we do not rely on it. "Night" in the
aggregates means slots where Weather.csv Iglob == 0 (no solar radiation), which is
timezone-free.
Some headers have trailing spaces: "%Time " (Resources), "Truss development time "
(Production), "stem_dens " (CropParameters), "Flavour " (TomQuality).

## GreenhouseClimate.csv key columns
Measured: Tair (°C), Rhair (%), HumDef, CO2air, Tot_PAR, Tot_PAR_Lamps, PipeGrow, PipeLow,
VentLee, Ventwind, EnScr, BlackScr, AssimLight, co2_dos, water_sup, Cum_irr (L/m², resets daily),
EC_drain_PC, pH_drain_PC.
Setpoint pairs: *_sp (requested setpoint) and *_vip (realized value from the process
computer - ReadMe section "VIP (realized setpoints)"). Pairs include t_heat_sp/vip,
co2_sp/vip, dx_sp/vip, scr_enrg_sp/vip, scr_blck_sp/vip, window_pos_lee_sp/vip,
water_sup_intervals_sp_min/vip_min (ReadMe writes it water_sup_int_*, CSV is _intervals_),
assim_sp/vip (lowercase in CSV; ReadMe writes Assim_sp), int_red/blue/white/farred_sp/vip.
t_vent_sp has NO t_vent_vip - the realized value is split into t_ventlee_vip and
t_ventwind_vip. Gaps measured on AICU: int_*_vip ~51% missing; t_vent_sp ~58%;
t_heat_vip and assim_vip <1%.
Weather.csv (5 min): Tout, Rhout, AbsHumOut, Iglob, PARout, RadSum, Rain, Windsp, Winddir, Pyrgeo.

## For Morning Brief cards (from the paper)
- One team had a mid-season drain EC spike from its algorithm neglecting EC: the brief
  should catch it. Find which folder via ReadMe.pdf.
- Late topping (two teams) left fruit unable to ripen before the end.
- Reference growers doubled stem density to 8 stems/m², raising labour costs.
- No pest, disease or sensor problems reported.
