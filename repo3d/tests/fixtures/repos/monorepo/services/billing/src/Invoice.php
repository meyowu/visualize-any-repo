<?php
namespace Acme\Billing;

use Acme\Billing\Tax\Rate;

final class Invoice
{
    public function __construct(private int $net) {}

    public static function draft(int $net): self { return new self($net); }

    public function toArray(): array { return ['gross' => Rate::apply($this->net)]; }
}
