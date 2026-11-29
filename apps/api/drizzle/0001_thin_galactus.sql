CREATE TYPE "public"."asset" AS ENUM('USDT', 'USDC', 'TRX', 'BNB', 'ETH', 'POL', 'AVAX', 'BTC', 'LTC', 'DOGE');--> statement-breakpoint
CREATE TYPE "public"."mode" AS ENUM('test', 'live');--> statement-breakpoint
CREATE TYPE "public"."network" AS ENUM('tron', 'bsc', 'ethereum', 'arbitrum', 'polygon', 'base', 'avalanche', 'bitcoin', 'litecoin', 'dogecoin');--> statement-breakpoint
CREATE TYPE "public"."oauth_provider" AS ENUM('google', 'telegram');--> statement-breakpoint
CREATE TYPE "public"."withdrawal_address_status" AS ENUM('awaiting_code', 'pending', 'active', 'cancelled', 'removed');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('draft', 'pending_review', 'approved', 'rejected', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."project_type" AS ENUM('website', 'telegram_bot', 'mobile_app', 'other');--> statement-breakpoint
CREATE TYPE "public"."provider_account_kind" AS ENUM('master', 'sub');--> statement-breakpoint
CREATE TYPE "public"."provider_account_status" AS ENUM('active', 'disabled', 'frozen');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('pending', 'awaiting_payment', 'confirming', 'paid', 'underpaid', 'overpaid', 'expired', 'paid_late', 'canceled', 'on_hold', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."deposit_address_status" AS ENUM('free', 'reserved', 'cooldown');--> statement-breakpoint
CREATE TYPE "public"."reservation_release_reason" AS ENUM('paid', 'canceled', 'expired', 'reselected');--> statement-breakpoint
CREATE TYPE "public"."deposit_status" AS ENUM('detected', 'credited', 'on_hold', 'unrecognized', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."ledger_account_kind" AS ENUM('custody', 'available', 'hold', 'revenue', 'exchange_fees', 'quarantine', 'unrecognized');--> statement-breakpoint
CREATE TYPE "public"."ledger_owner_type" AS ENUM('project', 'provider_account', 'system');--> statement-breakpoint
CREATE TYPE "public"."ledger_ref_type" AS ENUM('deposit', 'internal_transfer', 'conversion', 'payout', 'reconciliation_run');--> statement-breakpoint
CREATE TYPE "public"."ledger_transaction_type" AS ENUM('deposit_credit', 'deposit_release', 'deposit_refund', 'transfer', 'conversion_hold', 'conversion_complete', 'conversion_release', 'payout_hold', 'payout_complete', 'payout_release', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."internal_transfer_reason" AS ENUM('sweep', 'rebalance');--> statement-breakpoint
CREATE TYPE "public"."internal_transfer_status" AS ENUM('pending', 'submitted', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."conversion_status" AS ENUM('pending', 'submitted', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."payout_source" AS ENUM('manual', 'auto');--> statement-breakpoint
CREATE TYPE "public"."payout_status" AS ENUM('queued', 'submitted', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."webhook_event_type" AS ENUM('invoice.awaiting_payment', 'invoice.confirming', 'invoice.paid', 'invoice.underpaid', 'invoice.overpaid', 'invoice.on_hold', 'invoice.rejected', 'invoice.expired', 'invoice.canceled', 'invoice.paid_late', 'payout.completed', 'payout.failed', 'conversion.completed');--> statement-breakpoint
CREATE TYPE "public"."reconciliation_status" AS ENUM('ok', 'mismatch');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"password_hash" text,
	"email_verified_at" timestamp with time zone,
	"totp_secret_enc" text,
	"totp_enabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_email_lowercase" CHECK ("users"."email" = lower("users"."email")),
	CONSTRAINT "users_totp_enabled_has_secret" CHECK ("users"."totp_enabled_at" is null or "users"."totp_secret_enc" is not null)
);
--> statement-breakpoint
CREATE TABLE "oauth_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" "oauth_provider" NOT NULL,
	"provider_user_id" text NOT NULL,
	"email" text,
	"username" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_accounts_provider_user_uq" UNIQUE("provider","provider_user_id"),
	CONSTRAINT "oauth_accounts_user_provider_uq" UNIQUE("user_id","provider")
);
--> statement-breakpoint
CREATE TABLE "withdrawal_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"network" "network" NOT NULL,
	"address" text NOT NULL,
	"memo" text,
	"label" text,
	"status" "withdrawal_address_status" DEFAULT 'awaiting_code' NOT NULL,
	"code_hash" text,
	"cancel_token_hash" text,
	"activates_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "withdrawal_addresses_cancel_token_hash_unique" UNIQUE("cancel_token_hash")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"type" "project_type" NOT NULL,
	"name" text NOT NULL,
	"business_url" text NOT NULL,
	"country" text,
	"expected_monthly_volume_usd" numeric(20, 2),
	"description" text,
	"status" "project_status" DEFAULT 'draft' NOT NULL,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"fee_bps" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_fee_bps_range" CHECK ("projects"."fee_bps" between 0 and 10000),
	CONSTRAINT "projects_country_format" CHECK ("projects"."country" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
CREATE TABLE "project_settings" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"accepted_assets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"auto_convert_to" "asset",
	"auto_payout" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"adapter" text NOT NULL,
	"mode" "mode" NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "providers_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "provider_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"parent_id" uuid,
	"kind" "provider_account_kind" NOT NULL,
	"external_id" text NOT NULL,
	"label" text NOT NULL,
	"credentials_enc" jsonb,
	"status" "provider_account_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_accounts_provider_external_uq" UNIQUE("provider_id","external_id"),
	CONSTRAINT "provider_accounts_parent_by_kind" CHECK (("provider_accounts"."kind" = 'master' and "provider_accounts"."parent_id" is null) or ("provider_accounts"."kind" = 'sub' and "provider_accounts"."parent_id" is not null)),
	CONSTRAINT "provider_accounts_credentials_shape" CHECK ("provider_accounts"."credentials_enc" is null or (jsonb_typeof("provider_accounts"."credentials_enc") = 'object' and "provider_accounts"."credentials_enc" ?& array['apiKey', 'apiSecret'] and "provider_accounts"."credentials_enc" - 'apiKey' - 'apiSecret' = '{}'::jsonb))
);
--> statement-breakpoint
CREATE TABLE "provider_networks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"network" "network" NOT NULL,
	"asset" "asset" NOT NULL,
	"address_group" text NOT NULL,
	"deposit_enabled" boolean DEFAULT true NOT NULL,
	"withdraw_enabled" boolean DEFAULT true NOT NULL,
	"withdraw_fee" numeric(38, 18) DEFAULT '0' NOT NULL,
	"min_deposit" numeric(38, 18) DEFAULT '0' NOT NULL,
	CONSTRAINT "provider_networks_provider_network_asset_uq" UNIQUE("provider_id","network","asset")
);
--> statement-breakpoint
CREATE TABLE "provider_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "provider_events_provider_external_uq" UNIQUE("provider_id","external_id")
);
--> statement-breakpoint
CREATE TABLE "payment_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mode" "mode" NOT NULL,
	"slug" text NOT NULL,
	"amount_usd" numeric(20, 2),
	"title" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_links_slug_unique" UNIQUE("slug"),
	CONSTRAINT "payment_links_amount_positive" CHECK ("payment_links"."amount_usd" > 0)
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mode" "mode" NOT NULL,
	"payment_link_id" uuid,
	"order_id" text,
	"amount_usd" numeric(20, 2) NOT NULL,
	"paid_amount_usd" numeric(20, 2) DEFAULT '0' NOT NULL,
	"status" "invoice_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"success_url" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_project_mode_order_uq" UNIQUE("project_id","mode","order_id"),
	CONSTRAINT "invoices_amount_positive" CHECK ("invoices"."amount_usd" > 0),
	CONSTRAINT "invoices_paid_amount_non_negative" CHECK ("invoices"."paid_amount_usd" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invoice_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"network" "network" NOT NULL,
	"asset" "asset" NOT NULL,
	"rate_usd" numeric(38, 18) NOT NULL,
	"amount_asset" numeric(38, 18) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_quotes_rate_positive" CHECK ("invoice_quotes"."rate_usd" > 0),
	CONSTRAINT "invoice_quotes_amount_positive" CHECK ("invoice_quotes"."amount_asset" > 0)
);
--> statement-breakpoint
CREATE TABLE "deposit_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_account_id" uuid NOT NULL,
	"address_group" text NOT NULL,
	"address" text NOT NULL,
	"memo" text,
	"status" "deposit_address_status" DEFAULT 'free' NOT NULL,
	"cooldown_until" timestamp with time zone,
	"last_reserved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deposit_addresses_account_group_uq" UNIQUE("provider_account_id","address_group")
);
--> statement-breakpoint
CREATE TABLE "address_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deposit_address_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"network" "network" NOT NULL,
	"asset" "asset" NOT NULL,
	"reserved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"release_reason" "reservation_release_reason",
	"cooldown_until" timestamp with time zone,
	CONSTRAINT "address_reservations_release_consistent" CHECK (("address_reservations"."released_at" is null) = ("address_reservations"."release_reason" is null)),
	CONSTRAINT "address_reservations_expires_after_reserved" CHECK ("address_reservations"."expires_at" > "address_reservations"."reserved_at")
);
--> statement-breakpoint
CREATE TABLE "deposits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_account_id" uuid NOT NULL,
	"reservation_id" uuid,
	"invoice_id" uuid,
	"network" "network" NOT NULL,
	"asset" "asset" NOT NULL,
	"provider_deposit_id" text NOT NULL,
	"tx_hash" text,
	"amount" numeric(38, 18) NOT NULL,
	"from_address" text,
	"provider_status" text NOT NULL,
	"status" "deposit_status" DEFAULT 'detected' NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"credited_at" timestamp with time zone,
	CONSTRAINT "deposits_account_provider_deposit_uq" UNIQUE("provider_account_id","provider_deposit_id"),
	CONSTRAINT "deposits_amount_positive" CHECK ("deposits"."amount" > 0),
	CONSTRAINT "deposits_reservation_has_invoice" CHECK ("deposits"."reservation_id" is null or "deposits"."invoice_id" is not null),
	CONSTRAINT "deposits_invoice_by_status" CHECK (("deposits"."status" <> 'unrecognized' or "deposits"."invoice_id" is null)
        and ("deposits"."status" <> 'credited' or "deposits"."invoice_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mode" "mode" NOT NULL,
	"owner_type" "ledger_owner_type" NOT NULL,
	"owner_id" uuid,
	"asset" "asset" NOT NULL,
	"kind" "ledger_account_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_accounts_owner_asset_kind_uq" UNIQUE NULLS NOT DISTINCT("mode","owner_type","owner_id","asset","kind"),
	CONSTRAINT "ledger_accounts_owner_id_by_type" CHECK (("ledger_accounts"."owner_type" = 'system') = ("ledger_accounts"."owner_id" is null)),
	CONSTRAINT "ledger_accounts_kind_by_owner" CHECK (case "ledger_accounts"."owner_type"
        when 'project' then "ledger_accounts"."kind" in ('available', 'hold')
        when 'provider_account' then "ledger_accounts"."kind" = 'custody'
        else "ledger_accounts"."kind" in ('revenue', 'exchange_fees', 'quarantine', 'unrecognized')
      end)
);
--> statement-breakpoint
CREATE TABLE "ledger_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mode" "mode" NOT NULL,
	"type" "ledger_transaction_type" NOT NULL,
	"ref_type" "ledger_ref_type" NOT NULL,
	"ref_id" uuid NOT NULL,
	"description" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_transactions_type_matches_ref" CHECK (case
        when "ledger_transactions"."type" in ('deposit_credit', 'deposit_release', 'deposit_refund') then "ledger_transactions"."ref_type" = 'deposit'
        when "ledger_transactions"."type" = 'transfer' then "ledger_transactions"."ref_type" = 'internal_transfer'
        when "ledger_transactions"."type" in ('conversion_hold', 'conversion_complete', 'conversion_release') then "ledger_transactions"."ref_type" = 'conversion'
        when "ledger_transactions"."type" in ('payout_hold', 'payout_complete', 'payout_release') then "ledger_transactions"."ref_type" = 'payout'
        else true
      end),
	CONSTRAINT "ledger_transactions_adjustment_has_reason" CHECK ("ledger_transactions"."type" <> 'adjustment' or ("ledger_transactions"."description" is not null and "ledger_transactions"."created_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tx_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"amount" numeric(38, 18) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_amount_non_zero" CHECK ("ledger_entries"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "internal_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_account_id" uuid NOT NULL,
	"to_account_id" uuid NOT NULL,
	"asset" "asset" NOT NULL,
	"amount" numeric(38, 18) NOT NULL,
	"reason" "internal_transfer_reason" NOT NULL,
	"provider_transfer_id" text,
	"status" "internal_transfer_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "internal_transfers_distinct_accounts" CHECK ("internal_transfers"."from_account_id" <> "internal_transfers"."to_account_id"),
	CONSTRAINT "internal_transfers_amount_positive" CHECK ("internal_transfers"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "conversions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mode" "mode" NOT NULL,
	"from_asset" "asset" NOT NULL,
	"to_asset" "asset" NOT NULL,
	"amount_from" numeric(38, 18) NOT NULL,
	"amount_to" numeric(38, 18) NOT NULL,
	"quoted_rate" numeric(38, 18) NOT NULL,
	"fact_rate" numeric(38, 18),
	"spread_bps" integer NOT NULL,
	"provider_account_id" uuid,
	"provider_order_id" text,
	"status" "conversion_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "conversions_distinct_assets" CHECK ("conversions"."from_asset" <> "conversions"."to_asset"),
	CONSTRAINT "conversions_amount_from_positive" CHECK ("conversions"."amount_from" > 0),
	CONSTRAINT "conversions_amount_to_positive" CHECK ("conversions"."amount_to" > 0),
	CONSTRAINT "conversions_spread_bps_range" CHECK ("conversions"."spread_bps" between 0 and 10000)
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mode" "mode" NOT NULL,
	"withdrawal_address_id" uuid NOT NULL,
	"network" "network" NOT NULL,
	"asset" "asset" NOT NULL,
	"amount" numeric(38, 18) NOT NULL,
	"fee" numeric(38, 18) NOT NULL,
	"source" "payout_source" NOT NULL,
	"provider_account_id" uuid,
	"provider_withdrawal_id" text,
	"tx_hash" text,
	"status" "payout_status" DEFAULT 'queued' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "payouts_amount_positive" CHECK ("payouts"."amount" > 0),
	CONSTRAINT "payouts_fee_non_negative" CHECK ("payouts"."fee" >= 0)
);
--> statement-breakpoint
CREATE TABLE "webhook_endpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mode" "mode" NOT NULL,
	"url" text NOT NULL,
	"secret_enc" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mode" "mode" NOT NULL,
	"type" "webhook_event_type" NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"relayed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"attempt" integer NOT NULL,
	"response_status" integer,
	"response_body" text,
	"error" text,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_deliveries_event_endpoint_attempt_uq" UNIQUE("event_id","endpoint_id","attempt")
);
--> statement-breakpoint
CREATE TABLE "sanctions_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"network" "network" NOT NULL,
	"address" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sanctions_addresses_network_address_uq" UNIQUE("network","address")
);
--> statement-breakpoint
CREATE TABLE "reconciliation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" date NOT NULL,
	"provider_account_id" uuid NOT NULL,
	"asset" "asset" NOT NULL,
	"ledger_total" numeric(38, 18) NOT NULL,
	"actual_total" numeric(38, 18) NOT NULL,
	"diff" numeric(38, 18) NOT NULL,
	"status" "reconciliation_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_runs_date_account_asset_uq" UNIQUE("date","provider_account_id","asset")
);
--> statement-breakpoint
ALTER TABLE "payout_addresses" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "payout_addresses" CASCADE;--> statement-breakpoint
ALTER TABLE "merchants" DROP CONSTRAINT "merchants_wallet_address_unique";--> statement-breakpoint
ALTER TABLE "merchants" DROP CONSTRAINT "merchants_wallet_address_format";--> statement-breakpoint
ALTER TABLE "merchants" DROP CONSTRAINT "merchants_fee_bps_range";--> statement-breakpoint
ALTER TABLE "api_keys" DROP CONSTRAINT "api_keys_merchant_id_merchants_id_fk";
--> statement-breakpoint
DROP INDEX "api_keys_merchant_id_idx";--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "mode" SET DATA TYPE "public"."mode" USING "mode"::text::"public"."mode";--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "project_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "user_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "onboarding_tier" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawal_addresses" ADD CONSTRAINT "withdrawal_addresses_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_settings" ADD CONSTRAINT "project_settings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_accounts" ADD CONSTRAINT "provider_accounts_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_accounts" ADD CONSTRAINT "provider_accounts_parent_id_provider_accounts_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_networks" ADD CONSTRAINT "provider_networks_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_events" ADD CONSTRAINT "provider_events_provider_id_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_links" ADD CONSTRAINT "payment_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_payment_link_id_payment_links_id_fk" FOREIGN KEY ("payment_link_id") REFERENCES "public"."payment_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_quotes" ADD CONSTRAINT "invoice_quotes_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposit_addresses" ADD CONSTRAINT "deposit_addresses_provider_account_id_provider_accounts_id_fk" FOREIGN KEY ("provider_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "address_reservations" ADD CONSTRAINT "address_reservations_deposit_address_id_deposit_addresses_id_fk" FOREIGN KEY ("deposit_address_id") REFERENCES "public"."deposit_addresses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "address_reservations" ADD CONSTRAINT "address_reservations_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_provider_account_id_provider_accounts_id_fk" FOREIGN KEY ("provider_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_reservation_id_address_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."address_reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_transactions" ADD CONSTRAINT "ledger_transactions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_tx_id_ledger_transactions_id_fk" FOREIGN KEY ("tx_id") REFERENCES "public"."ledger_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_account_id_ledger_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_transfers" ADD CONSTRAINT "internal_transfers_from_account_id_provider_accounts_id_fk" FOREIGN KEY ("from_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_transfers" ADD CONSTRAINT "internal_transfers_to_account_id_provider_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversions" ADD CONSTRAINT "conversions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversions" ADD CONSTRAINT "conversions_provider_account_id_provider_accounts_id_fk" FOREIGN KEY ("provider_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_withdrawal_address_id_withdrawal_addresses_id_fk" FOREIGN KEY ("withdrawal_address_id") REFERENCES "public"."withdrawal_addresses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_provider_account_id_provider_accounts_id_fk" FOREIGN KEY ("provider_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_event_id_webhook_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."webhook_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_endpoint_id_webhook_endpoints_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."webhook_endpoints"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_provider_account_id_provider_accounts_id_fk" FOREIGN KEY ("provider_account_id") REFERENCES "public"."provider_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oauth_accounts_user_id_idx" ON "oauth_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "withdrawal_addresses_merchant_network_address_uq" ON "withdrawal_addresses" USING btree ("merchant_id","network","address") WHERE "withdrawal_addresses"."status" not in ('cancelled', 'removed');--> statement-breakpoint
CREATE INDEX "withdrawal_addresses_merchant_id_idx" ON "withdrawal_addresses" USING btree ("merchant_id");--> statement-breakpoint
CREATE INDEX "projects_merchant_id_idx" ON "projects" USING btree ("merchant_id");--> statement-breakpoint
CREATE INDEX "projects_status_idx" ON "projects" USING btree ("status");--> statement-breakpoint
CREATE INDEX "provider_accounts_parent_id_idx" ON "provider_accounts" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "provider_events_unprocessed_idx" ON "provider_events" USING btree ("created_at") WHERE "provider_events"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "payment_links_project_id_idx" ON "payment_links" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "invoices_project_created_idx" ON "invoices" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "invoices_status_expires_idx" ON "invoices" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "invoice_quotes_invoice_id_idx" ON "invoice_quotes" USING btree ("invoice_id","created_at");--> statement-breakpoint
CREATE INDEX "deposit_addresses_pick_idx" ON "deposit_addresses" USING btree ("address_group","status","last_reserved_at");--> statement-breakpoint
CREATE INDEX "deposit_addresses_address_idx" ON "deposit_addresses" USING btree ("address");--> statement-breakpoint
CREATE UNIQUE INDEX "address_reservations_active_address_uq" ON "address_reservations" USING btree ("deposit_address_id") WHERE "address_reservations"."released_at" is null;--> statement-breakpoint
CREATE INDEX "address_reservations_invoice_id_idx" ON "address_reservations" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "address_reservations_address_time_idx" ON "address_reservations" USING btree ("deposit_address_id","reserved_at");--> statement-breakpoint
CREATE INDEX "address_reservations_active_expires_idx" ON "address_reservations" USING btree ("expires_at") WHERE "address_reservations"."released_at" is null;--> statement-breakpoint
CREATE INDEX "deposits_tx_hash_idx" ON "deposits" USING btree ("tx_hash");--> statement-breakpoint
CREATE INDEX "deposits_invoice_id_idx" ON "deposits" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "deposits_pending_idx" ON "deposits" USING btree ("status") WHERE "deposits"."status" in ('detected', 'on_hold', 'unrecognized');--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_transactions_step_ref_uq" ON "ledger_transactions" USING btree ("type","ref_type","ref_id") WHERE "ledger_transactions"."type" <> 'adjustment';--> statement-breakpoint
CREATE INDEX "ledger_transactions_ref_idx" ON "ledger_transactions" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_tx_id_idx" ON "ledger_entries" USING btree ("tx_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_account_created_idx" ON "ledger_entries" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "internal_transfers_active_idx" ON "internal_transfers" USING btree ("status") WHERE "internal_transfers"."status" in ('pending', 'submitted');--> statement-breakpoint
CREATE INDEX "conversions_project_created_idx" ON "conversions" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "payouts_project_created_idx" ON "payouts" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "payouts_active_idx" ON "payouts" USING btree ("status") WHERE "payouts"."status" in ('queued', 'submitted');--> statement-breakpoint
CREATE INDEX "webhook_endpoints_project_mode_idx" ON "webhook_endpoints" USING btree ("project_id","mode");--> statement-breakpoint
CREATE INDEX "webhook_events_unrelayed_idx" ON "webhook_events" USING btree ("created_at") WHERE "webhook_events"."relayed_at" is null;--> statement-breakpoint
CREATE INDEX "webhook_events_project_created_idx" ON "webhook_events" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_endpoint_created_idx" ON "webhook_deliveries" USING btree ("endpoint_id","created_at");--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_keys_project_id_idx" ON "api_keys" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "api_keys" DROP COLUMN "merchant_id";--> statement-breakpoint
ALTER TABLE "merchants" DROP COLUMN "wallet_address";--> statement-breakpoint
ALTER TABLE "merchants" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "merchants" DROP COLUMN "fee_bps";--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_user_id_unique" UNIQUE("user_id");--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_onboarding_tier_range" CHECK ("merchants"."onboarding_tier" between 0 and 2);--> statement-breakpoint
DROP TYPE "public"."api_key_mode";