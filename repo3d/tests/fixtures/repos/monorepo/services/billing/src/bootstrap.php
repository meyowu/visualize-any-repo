<?php
spl_autoload_register(function ($class) {
    require __DIR__ . '/' . str_replace('\\', '/', substr($class, 13)) . '.php';
});
