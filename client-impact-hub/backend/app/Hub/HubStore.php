<?php

namespace App\Hub;

use Illuminate\Support\Facades\DB;

/** Server-side counterpart of the front end's Repository interface, on PostgreSQL. */
class HubStore
{
    private const DEFAULT_REFS = [
        'provinces' => [
            'Kinshasa', 'Kongo Central', 'Kwango', 'Kwilu', 'Mai-Ndombe', 'Équateur', 'Mongala', 'Nord-Ubangi', 'Sud-Ubangi', 'Tshuapa',
            'Tshopo', 'Bas-Uele', 'Haut-Uele', 'Ituri', 'Nord-Kivu', 'Sud-Kivu', 'Maniema', 'Haut-Katanga', 'Haut-Lomami', 'Lualaba',
            'Tanganyika', 'Kasaï', 'Kasaï-Central', 'Kasaï-Oriental', 'Lomami', 'Sankuru',
        ],
        'contractStatuses' => ['In progress', 'Signed', 'On hold', 'Rejected'],
        'domains' => ['Cash Management', 'Commerce International'],
        'products' => [],
        'teams' => ['IT', 'Business', 'Operations', 'Risk', 'Data', 'RM', 'Commerce International'],
        'people' => [],
        'clients' => [],
        'segments' => ['Corporate', 'PSI', 'SME'],
        'regions' => ['ALL', 'HO'],
    ];

    private const DEFAULT_SETTINGS = [
        'bankName' => '',
        'roleLabel' => 'Product and sales quality',
        'roleSubLabel' => 'Cash Management',
        'staleDays' => 14,
    ];

    public function loadAll(): array
    {
        $data = [];
        foreach (Records::TABLES as $kind => $def) {
            $data[$kind] = DB::table($def['table'])->get()->map(fn ($row) => Records::fromRow($kind, $row))->all();
        }
        $data['refs'] = array_merge(self::DEFAULT_REFS, $this->setting('refs') ?? []);
        $data['settings'] = array_merge(self::DEFAULT_SETTINGS, $this->setting('settings') ?? []);

        return $data;
    }

    public function replaceAll(array $data): void
    {
        DB::transaction(function () use ($data) {
            foreach (['saved_views', 'reviews', 'contracts', 'customers', 'actions', 'journal_entries', 'items', 'hub_settings'] as $table) {
                DB::table($table)->delete();
            }
            foreach (['items', 'journal', 'actions', 'reviews', 'customers', 'contracts', 'views'] as $kind) {
                $this->upsert($kind, $data[$kind] ?? []);
            }
            $this->saveSetting('refs', $data['refs']);
            $this->saveSetting('settings', $data['settings']);
        });
    }

    /** @param list<array<string, mixed>> $records */
    public function upsert(string $kind, array $records): void
    {
        if (! $records) {
            return;
        }
        $def = Records::TABLES[$kind];
        $columns = array_values(array_diff($def['fields'], ['id']));
        DB::transaction(function () use ($kind, $records, $def, $columns) {
            foreach (array_chunk($records, 200) as $chunk) {
                DB::table($def['table'])->upsert(array_map(fn ($r) => Records::toRow($kind, $r), $chunk), ['id'], $columns);
            }
        });
    }

    /** @param list<string> $ids */
    public function delete(string $kind, array $ids): void
    {
        if ($ids) {
            // Journal entries and actions follow their item (ON DELETE CASCADE).
            DB::table(Records::TABLES[$kind]['table'])->whereIn('id', $ids)->delete();
        }
    }

    public function setting(string $key): ?array
    {
        $row = DB::table('hub_settings')->where('key', $key)->first();

        return $row ? json_decode($row->value, true) : null;
    }

    public function saveSetting(string $key, array $value): void
    {
        DB::table('hub_settings')->upsert([['key' => $key, 'value' => json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]], ['key'], ['value']);
    }
}
