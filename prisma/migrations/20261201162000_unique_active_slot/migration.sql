-- Single-chair booking model; migration fails safely if existing active duplicates need reconciliation.
CREATE UNIQUE INDEX "Appointment_active_slot_unique" ON "Appointment" ("date", "time") WHERE "status" <> 'CANCELADO';
