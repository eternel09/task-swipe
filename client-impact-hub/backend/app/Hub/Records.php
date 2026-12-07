<?php

namespace App\Hub;

/**
 * Maps the camelCase records exchanged with the front end to database rows and back.
 * One table per record type; each entry lists [json field => column] and which columns hold JSON.
 */
final class Records
{
    public const TABLES = [
        'items' => [
            'table' => 'items',
            'fields' => [
                'id' => 'id', 'ref' => 'ref', 'domain' => 'domain', 'title' => 'title', 'shortTitle' => 'short_title',
                'type' => 'type', 'stage' => 'stage', 'status' => 'status', 'priority' => 'priority', 'attention' => 'attention',
                'product' => 'product', 'impactNature' => 'impact_nature', 'clientScope' => 'client_scope', 'clients' => 'clients',
                'segments' => 'segments', 'region' => 'region', 'leadTeam' => 'lead_team', 'involvedTeams' => 'involved_teams',
                'accountable' => 'accountable', 'targetDate' => 'target_date', 'openedDate' => 'opened_date', 'crRefs' => 'cr_refs',
                'request' => 'request', 'executiveSummary' => 'executive_summary', 'excoAsk' => 'exco_ask', 'holdReason' => 'hold_reason',
                'suggested' => 'suggested', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at', 'closedAt' => 'closed_at',
            ],
            'json' => ['clients', 'segments', 'involved_teams', 'cr_refs', 'suggested'],
            // Text columns that are NOT NULL: an absent value is stored as an empty string.
            'text' => ['request', 'executive_summary', 'lead_team'],
        ],
        'journal' => [
            'table' => 'journal_entries',
            'fields' => ['id' => 'id', 'itemId' => 'item_id', 'date' => 'date', 'author' => 'author', 'kind' => 'kind', 'text' => 'text'],
            'json' => [],
            'text' => ['text'],
        ],
        'actions' => [
            'table' => 'actions',
            'fields' => ['id' => 'id', 'itemId' => 'item_id', 'description' => 'description', 'owner' => 'owner', 'dueDate' => 'due_date', 'status' => 'status', 'doneAt' => 'done_at'],
            'json' => [],
            'text' => ['owner'],
        ],
        'reviews' => [
            'table' => 'reviews',
            'fields' => ['id' => 'id', 'asOf' => 'as_of', 'title' => 'title', 'presenter' => 'presenter', 'managementActions' => 'management_actions', 'snapshot' => 'snapshot', 'createdAt' => 'created_at'],
            'json' => ['management_actions', 'snapshot'],
            'text' => ['title'],
        ],
        'customers' => [
            'table' => 'customers',
            'fields' => ['id' => 'id', 'name' => 'name', 'province' => 'province', 'segment' => 'segment', 'relationshipManager' => 'relationship_manager', 'notes' => 'notes', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at'],
            'json' => [],
            'text' => ['province'],
        ],
        'contracts' => [
            'table' => 'contracts',
            'fields' => ['id' => 'id', 'ref' => 'ref', 'customerId' => 'customer_id', 'status' => 'status', 'steps' => 'steps', 'notes' => 'notes', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at'],
            'json' => ['steps'],
            'text' => ['status'],
        ],
        'views' => [
            'table' => 'saved_views',
            'fields' => ['id' => 'id', 'name' => 'name', 'mode' => 'mode', 'filters' => 'filters'],
            'json' => ['filters'],
            'text' => [],
        ],
    ];

    /** @param array<string, mixed> $record */
    public static function toRow(string $kind, array $record): array
    {
        $def = self::TABLES[$kind];
        $row = [];
        foreach ($def['fields'] as $field => $column) {
            $value = $record[$field] ?? null;
            if (in_array($column, $def['json'], true)) {
                // Keep "{}" for objects such as view filters, "[]" for lists.
                $row[$column] = $value === null ? null : json_encode($value === [] && $column === 'filters' ? new \stdClass : $value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            } elseif ($value === null && in_array($column, $def['text'], true)) {
                $row[$column] = '';
            } else {
                $row[$column] = $value;
            }
        }

        return $row;
    }

    /** Null columns are omitted, as the front end expects optional fields to be absent. */
    public static function fromRow(string $kind, object $row): array
    {
        $def = self::TABLES[$kind];
        $out = [];
        foreach ($def['fields'] as $field => $column) {
            $value = $row->{$column} ?? null;
            if ($value === null) {
                continue;
            }
            if (in_array($column, $def['json'], true)) {
                $value = json_decode($value, false);
            } elseif ($column === 'ref') {
                $value = (int) $value;
            }
            $out[$field] = $value;
        }

        return $out;
    }
}
