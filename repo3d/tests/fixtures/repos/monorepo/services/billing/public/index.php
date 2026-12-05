<?php
require __DIR__ . '/../src/bootstrap.php';

use Acme\Billing\Invoice;

echo json_encode(Invoice::draft(1999)->toArray());
