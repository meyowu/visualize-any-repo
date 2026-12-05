package money

import "fmt"

// Format renders minor units as a decimal amount.
func Format(minor int64, currency string) string {
	return fmt.Sprintf("%d.%02d %s", minor/100, minor%100, currency)
}
