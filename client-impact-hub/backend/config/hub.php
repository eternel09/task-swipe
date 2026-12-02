<?php

return [
    // First account, created or updated at start-up by "php artisan hub:user --from-env".
    'admin' => [
        'email' => env('ADMIN_EMAIL'),
        'name' => env('ADMIN_NAME', 'Administrator'),
        'password' => env('ADMIN_PASSWORD'),
    ],
];
