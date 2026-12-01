// Error texts (is, en) for the two APIs that change a recorded day: corrections
// (worked shifts) and absences (sick shifts). Shared by the timesheet and the week
// overview so the same refusal reads the same everywhere.

export type Lang = "is" | "en";

export const ABSENCE_ERRORS: Record<string, [string, string]> = {
  overlaps_shift: ["Starfsmaðurinn er með skráða vakt á þessum tíma", "The employee has a recorded shift at that time"],
  absence_overlaps: ["Veikindi eru þegar skráð á þessum tíma", "Sick leave is already recorded at that time"],
  entitlement_exhausted: ["Veikindaréttur er fullnýttur", "The sick-leave entitlement is used up"],
  too_long: ["Vakt getur ekki verið lengri en 16 klst", "A shift cannot exceed 16 hours"],
  future_date: ["Dagsetningin er of langt fram í tímann", "The date is too far ahead"],
  invalid_time: ["Settu inn upphaf og lok vaktar", "Enter the start and end of the shift"],
  period_locked: ["Uppgjör tímabilsins er læst", "The period's payroll is locked"],
  forbidden: ["Þú hefur ekki heimild fyrir þennan starfsmann", "You may not record for this employee"],
  shift_not_found: ["Vaktin er ekki lengur í planinu — endurhlaða síðuna", "The shift is no longer in the plan — reload the page"],
  shift_cancelled: ["Vaktin var felld niður í planinu", "The shift was cancelled in the plan"],
  shift_not_employee: ["Vaktin tilheyrir öðrum starfsmanni", "The shift belongs to another employee"],
};

export const CORRECTION_ERRORS: Record<string, [string, string]> = {
  correction_overlaps: ["Vaktin skarast á við aðra stimplun sama dag", "The shift overlaps another punch that day"],
  period_locked: ["Tímabilið er læst", "The period is locked"],
  future_time: ["Tími í framtíðinni", "The time is in the future"],
  too_old: ["Eldra en 62 dagar — ekki hægt að breyta hér", "Older than 62 days — cannot be changed here"],
  staff_not_found: ["Starfsmaður fannst ekki eða er ekki samþykktur", "Employee not found or not approved"],
  manager_required: ["Aðeins vaktstjóri eða ofar", "Manager or above only"],
  time_required: ["Settu inn a.m.k. einn tíma", "Enter at least one time"],
  invalid_time: ["Ógildur tími", "Invalid time"],
  invalid_date: ["Ógild dagsetning", "Invalid date"],
  replace_not_on_day: ["Vaktin er ekki lengur á þessum degi — endurhlaða síðuna", "The shift is no longer on that day — reload the page"],
  replace_partial_shift: ["Veldu heila vakt", "Choose a whole shift"],
  punches_changed_since_request: ["Stimplanir breyttust — endurhlaða og reyna aftur", "Punches changed — reload and retry"],
  forbidden: ["Þú hefur ekki heimild til þessa", "You are not allowed to do this"],
  direct_required: ["Hlé má aðeins setja inn hjá þeim sem eru undir þér (eigandi: hjá hverjum sem er)", "A break can only be inserted for those below you (the owner: for anyone)"],
  invalid_break: ["Settu inn upphaf og lok hlésins", "Enter the start and end of the break"],
  break_outside_shift: ["Hléð þarf að vera innan vaktarinnar", "The break must lie inside the shift"],
  break_shift_open: ["Vaktin er ekki lokuð — ljúktu henni fyrst", "The shift is not closed — end it first"],
};

export const errorText = (table: Record<string, [string, string]>, code: unknown, lang: Lang, fallback: string) =>
  (typeof code === "string" && table[code]?.[lang === "is" ? 0 : 1]) || fallback;
