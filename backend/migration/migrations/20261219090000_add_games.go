package migrations

import (
	"socialpredict/migration"
	"socialpredict/models"

	"gorm.io/gorm"
)

// MigrateAddGames creates the casino settings and game transaction log tables.
func MigrateAddGames(db *gorm.DB) error {
	return db.AutoMigrate(&models.GameSettings{}, &models.GameTransaction{})
}

func init() {
	migration.Register("20261219090000", func(db *gorm.DB) error {
		return MigrateAddGames(db)
	})
}
