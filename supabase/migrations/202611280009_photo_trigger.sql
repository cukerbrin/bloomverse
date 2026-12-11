begin;

-- Auth-side FK cascades can delete a plant outside a browser/service RPC.
-- This trigger's fixed empty search path and private EXECUTE grants stay in place.
alter function bloomverse_private.bv_photo_sync() security definer;

commit;
