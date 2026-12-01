CREATE TABLE "releases" (
	"id" serial PRIMARY KEY NOT NULL,
	"release_id" text NOT NULL,
	"kind" text NOT NULL,
	"phase" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	CONSTRAINT "releases_release_id_unique" UNIQUE("release_id")
);
