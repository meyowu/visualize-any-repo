<?php
namespace Acme\Billing\Tax;

final class Rate
{
    public static function apply(int $net): int { return intdiv($net * 120, 100); }
}
