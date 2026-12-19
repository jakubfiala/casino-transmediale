package models

import "time"

// GameSettings is the single row (ID 1) of global casino settings.
type GameSettings struct {
	ID        uint      `gorm:"primaryKey"`
	HappyHour bool      `gorm:"not null;default:false"`
	UpdatedBy string    `gorm:"size:64"`
	UpdatedAt time.Time
}

// GameTransaction records one balance change made by a casino game, so wins and losses can be audited.
type GameTransaction struct {
	ID           int64     `gorm:"primaryKey"`
	Username     string    `gorm:"not null;size:64;index"`
	GameID       string    `gorm:"not null;size:40;index"`
	Amount       int64     `gorm:"not null"`
	BalanceAfter int64     `gorm:"not null"` // account balance, not credit
	CreatedAt    time.Time `gorm:"index"`
}
