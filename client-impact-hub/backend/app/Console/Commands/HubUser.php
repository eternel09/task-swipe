<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('hub:user {email? : Email used to sign in} {name? : Name shown in the journal} {--password= : Password (asked if omitted)} {--from-env : Create or update the administrator from ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD}')]
#[Description('Create a user, or update their name and password')]
class HubUser extends Command
{
    public function handle(): int
    {
        if ($this->option('from-env')) {
            $email = config('hub.admin.email');
            $name = config('hub.admin.name');
            $password = config('hub.admin.password');
            if (! $email || ! $password) {
                $this->warn('ADMIN_EMAIL or ADMIN_PASSWORD is not set: no administrator created.');

                return self::SUCCESS;
            }
        } else {
            $email = $this->argument('email') ?? $this->ask('Email');
            $name = $this->argument('name') ?? $this->ask('Name');
            $password = $this->option('password') ?? $this->secret('Password');
        }

        $email = mb_strtolower(trim((string) $email));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error("\"{$email}\" is not a valid email address.");

            return self::FAILURE;
        }
        if (mb_strlen((string) $password) < 10 || preg_match('/change-moi|changeme|password/i', (string) $password)) {
            $this->error('Choose a real password of at least 10 characters.');

            return self::FAILURE;
        }

        $user = User::updateOrCreate(['email' => $email], ['name' => $name ?: $email, 'password' => $password]);
        $this->info(($user->wasRecentlyCreated ? 'User created: ' : 'User updated: ').$email);

        return self::SUCCESS;
    }
}
