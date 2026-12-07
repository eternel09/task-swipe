<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Customers get their own record and become the source of customer data.
 * A contract now only points to its customer; name and province are read from the record.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $t) {
            $t->string('id', 64)->primary();
            $t->string('name')->index();
            $t->string('province')->index();
            $t->string('segment')->nullable();
            $t->string('relationship_manager')->nullable();
            $t->text('notes')->nullable();
            $t->string('created_at', 32);
            $t->string('updated_at', 32);
        });

        Schema::table('contracts', function (Blueprint $t) {
            $t->string('customer_id', 64)->nullable()->index();
            // Kept for history only: these two columns are no longer read or written.
            $t->string('province')->nullable()->change();
            $t->string('client')->nullable()->change();
        });

        // Existing contracts: one customer record per client name (case-insensitive), with that contract's province.
        $now = now()->toIso8601String();
        $byName = [];
        foreach (DB::table('contracts')->whereNull('customer_id')->orderBy('ref')->get() as $contract) {
            $name = trim((string) $contract->client);
            if ($name === '') {
                continue;
            }
            $key = mb_strtolower($name);
            if (! isset($byName[$key])) {
                $byName[$key] = (string) Str::uuid();
                DB::table('customers')->insert([
                    'id' => $byName[$key], 'name' => $name, 'province' => (string) $contract->province,
                    'created_at' => $contract->created_at ?: $now, 'updated_at' => $now,
                ]);
            }
            DB::table('contracts')->where('id', $contract->id)->update(['customer_id' => $byName[$key]]);
        }
    }

    public function down(): void
    {
        // Put the name and province back on the contracts before dropping the records.
        foreach (DB::table('contracts')->whereNotNull('customer_id')->get() as $contract) {
            $customer = DB::table('customers')->where('id', $contract->customer_id)->first();
            if ($customer) {
                DB::table('contracts')->where('id', $contract->id)->update(['client' => $customer->name, 'province' => $customer->province]);
            }
        }
        Schema::table('contracts', fn (Blueprint $t) => $t->dropColumn('customer_id'));
        Schema::dropIfExists('customers');
    }
};
