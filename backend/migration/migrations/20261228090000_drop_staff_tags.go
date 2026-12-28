package migrations

import (
	"socialpredict/migration"

	"gorm.io/gorm"
)

// MigrateDropStaffTags removes the free-form staff tags table; market tags replaced it.
// Databases that never ran the (since deleted) migration that created it have nothing to drop.
func MigrateDropStaffTags(db *gorm.DB) error {
	return db.Migrator().DropTable("staff_tags")
}

func init() {
	migration.Register("20261228090000", func(db *gorm.DB) error {
		return MigrateDropStaffTags(db)
	})
}
