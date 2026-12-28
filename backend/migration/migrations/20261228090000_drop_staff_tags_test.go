package migrations_test

import (
	"testing"

	"socialpredict/migration/migrations"
	"socialpredict/models/modelstesting"
)

func TestMigrateDropStaffTags(t *testing.T) {
	db := modelstesting.NewTestDB(t)
	if err := db.Exec("CREATE TABLE staff_tags (id integer primary key, tag text)").Error; err != nil {
		t.Fatal(err)
	}
	for range 2 { // the second run covers databases that never had the table
		if err := migrations.MigrateDropStaffTags(db); err != nil {
			t.Fatal(err)
		}
		if db.Migrator().HasTable("staff_tags") {
			t.Fatal("staff_tags still exists")
		}
	}
}
