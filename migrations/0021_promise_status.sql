-- Estado de las promesas de pago registradas en gestión de cobro.
-- pending: promesa vigente; kept: cliente cumplió; broken: cliente incumplió.
ALTER TABLE collection_activities
  ADD COLUMN promise_status TEXT CHECK (promise_status IS NULL OR promise_status IN ('pending', 'kept', 'broken'));

UPDATE collection_activities
   SET promise_status = 'pending'
 WHERE type = 'promise' AND promise_status IS NULL;

CREATE INDEX IF NOT EXISTS ix_collection_activities_promise_status
  ON collection_activities (org_id, promise_status, promise_date);
