CREATE TABLE "country_adjustments" (
	"country" text PRIMARY KEY NOT NULL,
	"public_holidays" numeric NOT NULL,
	"personal_holidays" numeric NOT NULL,
	"sick_days" numeric NOT NULL,
	"month_shares" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"capacity_mode" text NOT NULL,
	CONSTRAINT "system_settings_single_row" CHECK ("system_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "team_fte" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"effective_from" date NOT NULL,
	"fte" numeric NOT NULL,
	"reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_fte" ADD CONSTRAINT "team_fte_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- FR-22 (sean, 1 Dec 2026): a system already in use switches to high-level mode (Detailed is switched off for now).
-- An empty database (a new system, the demo, the tests) gets no row, which means Detailed.
INSERT INTO "system_settings" ("id", "capacity_mode") SELECT 1, 'High level' WHERE EXISTS (SELECT 1 FROM "teams") ON CONFLICT DO NOTHING;
