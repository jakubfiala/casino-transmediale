package users

import (
	"context"
	"crypto/rand"
)

// ResetPassword replaces a user's password with a generated one and returns it; only its hash is stored.
// As with admin-created users, everyone but bots must then choose their own password.
func (s *Service) ResetPassword(ctx context.Context, username string) (string, error) {
	if err := validateUsername(username); err != nil {
		return "", err
	}
	user, err := s.requireUser(ctx, username)
	if err != nil {
		return "", err
	}
	repo, err := s.credentialsRepository()
	if err != nil {
		return "", err
	}

	// 16 base32 characters are 80 random bits, still short enough to type from a screen.
	password := rand.Text()[:16]
	hashed, err := hashPassword(password)
	if err != nil {
		return "", err
	}
	if err := repo.UpdatePassword(ctx, username, hashed, !user.IsBot); err != nil {
		return "", err
	}
	return password, nil
}
