package marketedits

import (
	"errors"

	dusers "socialpredict/internal/domain/users"
	"socialpredict/models"

	"gorm.io/gorm"
)

var ErrNotStaff = errors.New("only admins and active moderators can delete markets")

// DeleteMarket soft-deletes a standalone market. Bets on an unresolved market are refunded the
// way an N/A resolution refunds them; a resolved market's payouts stand.
func (s *Service) DeleteMarket(actor string, marketID int64) error {
	if err := s.requireStaff(actor); err != nil {
		return err
	}
	var market models.Market
	if err := s.db.First(&market, marketID).Error; err != nil {
		return notFound(err)
	}
	var grouped int64
	if err := s.db.Model(&models.MarketGroupMember{}).Where("market_id = ?", marketID).Count(&grouped).Error; err != nil {
		return err
	}
	if grouped > 0 {
		return ErrInGroup
	}
	return s.db.Transaction(func(tx *gorm.DB) error { return deleteMarket(tx, market) })
}

// DeleteGroup soft-deletes a market group and all its answer markets, refunding as DeleteMarket does.
func (s *Service) DeleteGroup(actor string, groupID int64) error {
	if err := s.requireStaff(actor); err != nil {
		return err
	}
	var group models.MarketGroup
	if err := s.db.First(&group, groupID).Error; err != nil {
		return notFound(err)
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		var children []models.Market
		if err := tx.Where("id IN (?)", tx.Model(&models.MarketGroupMember{}).Select("market_id").Where("group_id = ?", groupID)).
			Find(&children).Error; err != nil {
			return err
		}
		for _, m := range children {
			if err := deleteMarket(tx, m); err != nil {
				return err
			}
		}
		if err := tx.Where("group_id = ?", groupID).Delete(&models.MarketGroupMember{}).Error; err != nil {
			return err
		}
		return tx.Delete(&group).Error
	})
}

func deleteMarket(tx *gorm.DB, market models.Market) error {
	if !market.IsResolved {
		var refunds []struct {
			Username string
			Total    int64
		}
		if err := tx.Model(&models.Bet{}).Select("username, SUM(amount) AS total").
			Where("market_id = ?", market.ID).Group("username").Scan(&refunds).Error; err != nil {
			return err
		}
		for _, r := range refunds {
			if r.Total == 0 {
				continue
			}
			if err := tx.Model(&models.User{}).Where("username = ?", r.Username).
				Update("account_balance", gorm.Expr("account_balance + ?", r.Total)).Error; err != nil {
				return err
			}
		}
	}
	if err := tx.Where("market_id = ?", market.ID).Delete(&models.Bet{}).Error; err != nil {
		return err
	}
	return tx.Delete(&market).Error
}

func (s *Service) requireStaff(actor string) error {
	var user models.User
	if actor == "" || s.db.Select("user_type", "moderator_status").Where("username = ?", actor).First(&user).Error != nil {
		return ErrNotStaff
	}
	switch dusers.NormalizeUserType(user.UserType) {
	case dusers.UserTypeAdmin:
		return nil
	case dusers.UserTypeModerator:
		if dusers.NormalizeModeratorStatus(user.UserType, user.ModeratorStatus) == dusers.ModeratorStatusActive {
			return nil
		}
	}
	return ErrNotStaff
}
