<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Client contracts: province, client, four validation steps (state, date, note) and a status. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contracts', function (Blueprint $t) {
            $t->string('id', 64)->primary();
            $t->unsignedInteger('ref')->unique();
            $t->string('province')->index();
            $t->string('client')->index();
            $t->string('status')->index();
            $t->jsonb('steps');
            // While in progress: who holds the file and where it goes next.
            $t->text('routing')->nullable();
            $t->text('notes')->nullable();
            $t->string('created_at', 32);
            $t->string('updated_at', 32);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contracts');
    }
};
