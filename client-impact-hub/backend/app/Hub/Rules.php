<?php

namespace App\Hub;

use Closure;
use Illuminate\Validation\Rule;

/** Validation rules mirroring the front end's Zod schemas. Nothing invalid reaches the database. */
final class Rules
{
    public const STAGES = [
        'Client case' => ['Opened', 'Under analysis', 'Waiting on client', 'Waiting internal', 'Resolved', 'Closed'],
        'Problem' => ['Identified', 'Root-cause analysis', 'Fix in progress', 'Regression testing', 'Under observation', 'Closed'],
        'Enhancement' => ['Need expressed', 'CR drafting', 'CR approved', 'Development', 'UAT', 'Go-live', 'Closed'],
        'Project' => ['Scoping', 'In progress', 'Delivered', 'Closed'],
    ];

    private const ISO = ['string', 'min:8', 'max:32'];

    public static function item(string $p): array
    {
        return [
            "$p.id" => ['required', 'string', 'max:64'],
            "$p.ref" => ['required', 'integer', 'min:1'],
            "$p.domain" => ['required', 'string', 'max:255'],
            "$p.title" => ['required', 'string', 'max:2000'],
            "$p.shortTitle" => ['required', 'string', 'max:32'],
            "$p.type" => ['required', Rule::in(array_keys(self::STAGES))],
            "$p.stage" => ['required', 'string', function (string $attribute, mixed $value, Closure $fail) {
                $type = data_get(request()->all(), preg_replace('/\.stage$/', '.type', $attribute));
                if (! in_array($value, self::STAGES[$type] ?? [], true)) {
                    $fail('The stage does not belong to the item type.');
                }
            }],
            "$p.status" => ['required', Rule::in(['Open', 'In progress', 'On hold', 'Closed'])],
            "$p.priority" => ['nullable', Rule::in(['Critical', 'High', 'Medium'])],
            "$p.attention" => ['nullable', Rule::in(['Immediate escalation', 'Decision needed', 'Monitoring'])],
            "$p.product" => ['nullable', 'string', 'max:255'],
            "$p.impactNature" => ['nullable', Rule::in(['Productivity', 'Service quality', 'Client impact', 'Reputational risk'])],
            "$p.clientScope" => ['required', Rule::in(['Multiple clients', 'Named clients'])],
            "$p.clients" => ['present', 'array'], "$p.clients.*" => ['string', 'max:255'],
            "$p.segments" => ['present', 'array'], "$p.segments.*" => ['string', 'max:255'],
            "$p.region" => ['nullable', 'string', 'max:255'],
            "$p.leadTeam" => ['present', 'nullable', 'string', 'max:255'],
            "$p.involvedTeams" => ['present', 'array'], "$p.involvedTeams.*" => ['string', 'max:255'],
            "$p.accountable" => ['nullable', 'string', 'max:255'],
            "$p.targetDate" => ['nullable', ...self::ISO],
            "$p.openedDate" => ['nullable', ...self::ISO],
            "$p.crRefs" => ['present', 'array'], "$p.crRefs.*" => ['string', 'max:40'],
            "$p.request" => ['present', 'nullable', 'string', 'max:20000'],
            "$p.executiveSummary" => ['present', 'nullable', 'string', 'max:20000'],
            "$p.excoAsk" => ['nullable', 'string', 'max:20000'],
            "$p.holdReason" => ['nullable', 'string', 'max:2000'],
            "$p.suggested" => ['nullable', 'array'], "$p.suggested.*" => [Rule::in(['type', 'product'])],
            "$p.createdAt" => ['required', ...self::ISO],
            "$p.updatedAt" => ['required', ...self::ISO],
            "$p.closedAt" => ['nullable', ...self::ISO],
        ];
    }

    public static function journal(string $p): array
    {
        return [
            "$p.id" => ['required', 'string', 'max:64'],
            "$p.itemId" => ['required', 'string', 'max:64'],
            "$p.date" => ['required', ...self::ISO],
            "$p.author" => ['nullable', 'string', 'max:255'],
            "$p.kind" => ['required', Rule::in(['Update', 'IT comment', 'Action note', 'Decision'])],
            "$p.text" => ['present', 'nullable', 'string', 'max:20000'],
        ];
    }

    public static function action(string $p): array
    {
        return [
            "$p.id" => ['required', 'string', 'max:64'],
            "$p.itemId" => ['required', 'string', 'max:64'],
            "$p.description" => ['required', 'string', 'max:5000'],
            "$p.owner" => ['present', 'nullable', 'string', 'max:255'],
            "$p.dueDate" => ['nullable', ...self::ISO],
            "$p.status" => ['required', Rule::in(['Open', 'Done'])],
            "$p.doneAt" => ['nullable', ...self::ISO],
        ];
    }

    public static function customer(string $p): array
    {
        return [
            "$p.id" => ['required', 'string', 'max:64'],
            "$p.name" => ['required', 'string', 'max:255'],
            "$p.province" => ['present', 'nullable', 'string', 'max:255'],
            "$p.segment" => ['nullable', 'string', 'max:255'],
            "$p.relationshipManager" => ['nullable', 'string', 'max:255'],
            "$p.notes" => ['nullable', 'string', 'max:20000'],
            "$p.createdAt" => ['required', ...self::ISO],
            "$p.updatedAt" => ['required', ...self::ISO],
        ];
    }

    /** A contract points to its customer. It carries no customer data of its own. */
    public static function contract(string $p): array
    {
        $rules = [
            "$p.id" => ['required', 'string', 'max:64'],
            "$p.ref" => ['required', 'integer', 'min:1'],
            "$p.customerId" => ['required', 'string', 'max:64'],
            "$p.status" => ['present', 'nullable', 'string', 'max:255'],
            "$p.steps" => ['required', 'array'],
            "$p.notes" => ['nullable', 'string', 'max:20000'],
            "$p.createdAt" => ['required', ...self::ISO],
            "$p.updatedAt" => ['required', ...self::ISO],
        ];
        foreach (['prospection', 'risk', 'compliance', 'legal'] as $step) {
            $rules["$p.steps.$step"] = ['required', 'array'];
            $rules["$p.steps.$step.state"] = ['required', Rule::in(['Pending', 'In progress', 'Cleared', 'Rejected'])];
            $rules["$p.steps.$step.date"] = ['nullable', ...self::ISO];
            $rules["$p.steps.$step.note"] = ['nullable', 'string', 'max:5000'];
        }

        return $rules;
    }

    public static function review(string $p): array
    {
        $at = $p === '' ? '' : "$p.";

        return [
            "{$at}id" => ['required', 'string', 'max:64'],
            "{$at}asOf" => ['required', ...self::ISO],
            "{$at}title" => ['present', 'nullable', 'string', 'max:255'],
            "{$at}presenter" => ['nullable', 'string', 'max:255'],
            "{$at}managementActions" => ['present', 'array'], "{$at}managementActions.*" => ['string', 'max:2000'],
            "{$at}snapshot" => ['present', 'array'],
            "{$at}createdAt" => ['required', ...self::ISO],
        ] + self::item("{$at}snapshot.*");
    }

    public static function view(string $p): array
    {
        $at = $p === '' ? '' : "$p.";

        return [
            "{$at}id" => ['required', 'string', 'max:64'],
            "{$at}name" => ['required', 'string', 'max:255'],
            "{$at}mode" => ['required', Rule::in(['table', 'status', 'stage'])],
            "{$at}filters" => ['present', 'array'],
        ];
    }

    public static function refs(string $p): array
    {
        $at = $p === '' ? '' : "$p.";
        $rules = ["{$at}people" => ['present', 'array'], "{$at}people.*.name" => ['required', 'string', 'max:255'], "{$at}people.*.team" => ['present', 'nullable', 'string', 'max:255']];
        foreach (['domains', 'products', 'teams', 'clients', 'segments', 'regions'] as $list) {
            $rules["{$at}$list"] = ['present', 'array'];
            $rules["{$at}$list.*"] = ['string', 'max:255'];
        }
        // Lists added with the contracts module: absent from older backups.
        foreach (['provinces', 'contractStatuses'] as $list) {
            $rules["{$at}$list"] = ['sometimes', 'array'];
            $rules["{$at}$list.*"] = ['string', 'max:255'];
        }

        return $rules;
    }

    public static function settings(string $p): array
    {
        $at = $p === '' ? '' : "$p.";

        return [
            "{$at}bankName" => ['present', 'nullable', 'string', 'max:255'],
            // Logo as a data URL (the front end limits the file to 600 kB).
            "{$at}logo" => ['nullable', 'string', 'starts_with:data:image/', 'max:1200000'],
            "{$at}roleLabel" => ['present', 'nullable', 'string', 'max:255'],
            "{$at}roleSubLabel" => ['present', 'nullable', 'string', 'max:255'],
            "{$at}staleDays" => ['required', 'integer', 'min:1', 'max:365'],
            "{$at}portfolioColumns" => ['nullable', 'array'], "{$at}portfolioColumns.*" => ['string', 'max:40'],
        ];
    }

    public static function dataSet(): array
    {
        return ['items' => ['present', 'array'], 'journal' => ['present', 'array'], 'actions' => ['present', 'array'], 'reviews' => ['present', 'array'], 'customers' => ['sometimes', 'array'], 'contracts' => ['sometimes', 'array'], 'views' => ['nullable', 'array'], 'refs' => ['required', 'array'], 'settings' => ['required', 'array']]
            + self::item('items.*') + self::journal('journal.*') + self::action('actions.*') + self::review('reviews.*') + self::customer('customers.*') + self::contract('contracts.*') + self::view('views.*') + self::refs('refs') + self::settings('settings');
    }
}
