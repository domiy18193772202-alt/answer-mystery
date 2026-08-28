ALTER TABLE "analytics_events" ADD COLUMN "sequence" bigserial NOT NULL;
--> statement-breakpoint
CREATE FUNCTION am_gate6_immutable_row() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Gate 6 immutable record cannot be changed' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER reward_ledger_immutable BEFORE UPDATE OR DELETE ON reward_ledger FOR EACH ROW EXECUTE FUNCTION am_gate6_immutable_row();
--> statement-breakpoint
CREATE TRIGGER profile_snapshots_immutable BEFORE UPDATE OR DELETE ON profile_snapshots FOR EACH ROW EXECUTE FUNCTION am_gate6_immutable_row();
--> statement-breakpoint
CREATE TRIGGER profile_sources_immutable BEFORE UPDATE OR DELETE ON profile_sources FOR EACH ROW EXECUTE FUNCTION am_gate6_immutable_row();
--> statement-breakpoint
CREATE TRIGGER share_links_immutable BEFORE UPDATE OR DELETE ON share_links FOR EACH ROW EXECUTE FUNCTION am_gate6_immutable_row();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_ledger() RETURNS trigger AS $$
DECLARE balance bigint; original reward_ledger%ROWTYPE;
BEGIN
  PERFORM id FROM users WHERE id = NEW.owner_id FOR UPDATE;
  SELECT coalesce(sum(amount),0) INTO balance FROM reward_ledger WHERE owner_id = NEW.owner_id;
  IF balance + NEW.amount < 0 THEN RAISE EXCEPTION 'insufficient energy' USING ERRCODE = '23514'; END IF;
  IF NEW.source_type = 'REFERRAL' AND (NEW.kind <> 'EARN' OR NOT EXISTS (SELECT 1 FROM referral_attributions WHERE id = NEW.source_id AND inviter_id = NEW.owner_id AND status = 'QUALIFIED')) THEN
    RAISE EXCEPTION 'reward requires a qualified direct referral' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'REVERSAL' THEN
    SELECT * INTO original FROM reward_ledger WHERE id = NEW.reverses_entry_id;
    IF original.id IS NULL OR original.owner_id <> NEW.owner_id OR original.kind = 'REVERSAL' OR original.amount <> -NEW.amount THEN
      RAISE EXCEPTION 'invalid ledger reversal' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER reward_ledger_guard BEFORE INSERT ON reward_ledger FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_ledger();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_order() RETURNS trigger AS $$
DECLARE source_product products%ROWTYPE; source_offer offers%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'orders are retained for audit' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO source_product FROM products WHERE id = NEW.product_id;
    IF source_product.id IS NULL OR source_product.status <> 'ACTIVE' OR NEW.status <> 'CREATED' OR NEW.product_snapshot->>'id' <> NEW.product_id OR NEW.currency <> source_product.currency THEN
      RAISE EXCEPTION 'invalid order product snapshot' USING ERRCODE = '23514';
    END IF;
    IF NEW.offer_id IS NULL THEN
      IF NEW.amount_cents <> source_product.price_cents THEN RAISE EXCEPTION 'order price mismatch' USING ERRCODE = '23514'; END IF;
    ELSE
      SELECT * INTO source_offer FROM offers WHERE id = NEW.offer_id;
      IF source_offer.id IS NULL OR source_offer.product_id <> NEW.product_id OR NOT source_offer.active OR source_offer.starts_at > NEW.created_at OR (source_offer.expires_at IS NOT NULL AND source_offer.expires_at <= NEW.created_at) OR source_offer.price_cents <> NEW.amount_cents THEN
        RAISE EXCEPTION 'order offer mismatch' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    IF ROW(NEW.id,NEW.buyer_id,NEW.product_id,NEW.offer_id,NEW.request_id,NEW.fingerprint,NEW.product_snapshot,NEW.amount_cents,NEW.currency,NEW.created_at,NEW.expires_at) IS DISTINCT FROM ROW(OLD.id,OLD.buyer_id,OLD.product_id,OLD.offer_id,OLD.request_id,OLD.fingerprint,OLD.product_snapshot,OLD.amount_cents,OLD.currency,OLD.created_at,OLD.expires_at) THEN
      RAISE EXCEPTION 'order snapshot is immutable' USING ERRCODE = '55000';
    END IF;
    IF NOT ((OLD.status = 'CREATED' AND NEW.status IN ('PENDING_PAYMENT','CANCELLED','EXPIRED')) OR (OLD.status = 'PENDING_PAYMENT' AND NEW.status IN ('PAID','CANCELLED','EXPIRED')) OR (OLD.status = 'PAID' AND NEW.status = 'REFUNDED')) THEN
      RAISE EXCEPTION 'invalid order transition' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER orders_guard BEFORE INSERT OR UPDATE OR DELETE ON orders FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_order();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_payment() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'payment audit cannot be deleted' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'UPDATE' AND (ROW(NEW.id,NEW.order_id,NEW.provider,NEW.provider_transaction_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.order_id,OLD.provider,OLD.provider_transaction_id,OLD.created_at) OR OLD.status <> 'PENDING' OR NEW.status <> 'COMPLETED') THEN
    RAISE EXCEPTION 'invalid payment transition' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'COMPLETED' AND NOT EXISTS (SELECT 1 FROM orders WHERE id = NEW.order_id AND status = 'PAID') THEN
    RAISE EXCEPTION 'completed payment requires a paid order' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER payment_attempts_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_attempts FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_payment();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_entitlement() RETURNS trigger AS $$
DECLARE purchased orders%ROWTYPE; spent reward_ledger%ROWTYPE; product products%ROWTYPE; specs jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'entitlement audit cannot be deleted' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id,NEW.owner_id,NEW.product_id,NEW.type,NEW.resource_id,NEW.starts_at,NEW.expires_at,NEW.source_type,NEW.source_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.owner_id,OLD.product_id,OLD.type,OLD.resource_id,OLD.starts_at,OLD.expires_at,OLD.source_type,OLD.source_id,OLD.created_at) OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'entitlement grant is immutable' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.source_type = 'ORDER' THEN
    SELECT * INTO purchased FROM orders WHERE id = NEW.source_id;
    IF purchased.id IS NULL OR purchased.buyer_id <> NEW.owner_id OR purchased.product_id <> NEW.product_id OR purchased.status <> 'PAID' THEN RAISE EXCEPTION 'invalid entitlement order ownership' USING ERRCODE = '23514'; END IF;
    specs := purchased.product_snapshot->'entitlements';
  ELSIF NEW.source_type = 'ENERGY' THEN
    SELECT * INTO spent FROM reward_ledger WHERE id = NEW.source_id;
    SELECT * INTO product FROM products WHERE id = NEW.product_id;
    IF spent.id IS NULL OR spent.owner_id <> NEW.owner_id OR spent.kind <> 'SPEND' OR spent.source_type <> 'REDEMPTION' OR product.id IS NULL OR product.energy_cost IS NULL OR spent.amount <> -product.energy_cost THEN RAISE EXCEPTION 'invalid entitlement redemption' USING ERRCODE = '23514'; END IF;
    specs := product.entitlements;
  ELSE
    SELECT entitlements INTO specs FROM products WHERE id = NEW.product_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(specs) AS spec WHERE spec->>'type' = NEW.type AND spec->>'resourceId' = NEW.resource_id AND ((spec->>'durationDays' IS NULL AND NEW.expires_at IS NULL) OR (NEW.expires_at = NEW.starts_at + (spec->>'durationDays')::integer * interval '1 day'))) THEN
    RAISE EXCEPTION 'entitlement not included in the source product' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER entitlements_guard BEFORE INSERT OR UPDATE OR DELETE ON entitlements FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_entitlement();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_referral() RETURNS trigger AS $$
DECLARE source share_links%ROWTYPE; resolved_inviter text;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'referral audit cannot be deleted' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'UPDATE' AND (ROW(NEW.id,NEW.source_share_id,NEW.invitee_anonymous_id,NEW.attributed_at) IS DISTINCT FROM ROW(OLD.id,OLD.source_share_id,OLD.invitee_anonymous_id,OLD.attributed_at) OR OLD.status <> 'ATTRIBUTED') THEN
    RAISE EXCEPTION 'referral attribution cannot be overwritten' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO source FROM share_links WHERE id = NEW.source_share_id;
  resolved_inviter := source.owner_id;
  IF resolved_inviter IS NULL THEN SELECT target_user_id INTO resolved_inviter FROM identity_claims WHERE anonymous_identity_id = source.anonymous_owner_id; END IF;
  IF source.anonymous_owner_id = NEW.invitee_anonymous_id OR (NEW.inviter_id IS NOT NULL AND NEW.inviter_id IS DISTINCT FROM resolved_inviter) THEN RAISE EXCEPTION 'invalid direct inviter' USING ERRCODE = '23514'; END IF;
  IF NEW.status = 'QUALIFIED' THEN
    IF NOT EXISTS (SELECT 1 FROM identity_claims WHERE anonymous_identity_id = NEW.invitee_anonymous_id AND target_user_id = NEW.invitee_id) OR NOT EXISTS (SELECT 1 FROM test_attempts a JOIN result_snapshots r ON r.attempt_id=a.id AND r.supersedes_result_snapshot_id IS NULL WHERE a.id=NEW.qualifying_attempt_id AND a.user_id=NEW.invitee_id AND a.status='completed' AND a.started_at >= NEW.attributed_at) THEN
      RAISE EXCEPTION 'referral requires an owned completed and claimed result' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER referrals_guard BEFORE INSERT OR UPDATE OR DELETE ON referral_attributions FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_referral();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_profile_source() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profile_snapshots p JOIN result_snapshots r ON r.id=NEW.result_id JOIN test_attempts a ON a.id=r.attempt_id WHERE p.id=NEW.profile_id AND a.status='completed' AND r.supersedes_result_snapshot_id IS NULL AND ((p.owner_id IS NOT NULL AND p.owner_id=a.user_id) OR (p.anonymous_owner_id IS NOT NULL AND p.anonymous_owner_id=a.anonymous_identity_id))) THEN
    RAISE EXCEPTION 'profile source must be an owned canonical completed result' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER profile_source_guard BEFORE INSERT ON profile_sources FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_profile_source();
--> statement-breakpoint
CREATE FUNCTION am_gate6_guard_public_share() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(NEW.snapshot) AS key WHERE key NOT IN ('schemaVersion','kind','brand','worldName','worldSlug','testSlug','identityName','description','image','cta')) THEN
    RAISE EXCEPTION 'unknown public share field' USING ERRCODE = '23514';
  END IF;
  IF NEW.source_result_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM result_snapshots r JOIN test_attempts a ON a.id=r.attempt_id WHERE r.id=NEW.source_result_id AND r.supersedes_result_snapshot_id IS NULL AND a.status='completed' AND ((NEW.owner_id IS NOT NULL AND a.user_id=NEW.owner_id) OR (NEW.anonymous_owner_id IS NOT NULL AND a.anonymous_identity_id=NEW.anonymous_owner_id))) THEN
    RAISE EXCEPTION 'share source must belong to the creator' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER public_share_guard BEFORE INSERT ON share_links FOR EACH ROW EXECUTE FUNCTION am_gate6_guard_public_share();
--> statement-breakpoint
ALTER TABLE analytics_events ADD CONSTRAINT analytics_name_allowlist CHECK (name IN ('landing_view','world_list_view','world_view','test_started','test_completed','result_viewed','save_archive_cta_viewed','identity_claimed','profile_viewed','collection_viewed','share_created','share_opened','share_landing_viewed','share_test_started','share_test_completed','share_claimed','referral_qualified','reward_earned','reward_spent','offer_viewed','checkout_started','order_created','mock_payment_completed','entitlement_granted'));
