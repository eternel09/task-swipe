<?php

namespace App\Http\Controllers;

use App\Hub\HubStore;
use App\Hub\Rules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class HubController extends Controller
{
    public function __construct(private HubStore $store) {}

    public function index(): JsonResponse
    {
        return response()->json($this->store->loadAll())->header('Cache-Control', 'no-store');
    }

    public function replace(Request $request): JsonResponse
    {
        $data = $this->check($request, Rules::dataSet());
        $this->orphans($data);
        $this->store->replaceAll($data);

        return $this->done();
    }

    public function putItems(Request $request): JsonResponse
    {
        $data = $this->check($request, ['items' => ['present', 'array']] + Rules::item('items.*'));
        $this->store->upsert('items', $data['items']);

        return $this->done();
    }

    public function putJournal(Request $request): JsonResponse
    {
        $data = $this->check($request, ['journal' => ['present', 'array']] + Rules::journal('journal.*'));
        $this->store->upsert('journal', $data['journal']);

        return $this->done();
    }

    public function putActions(Request $request): JsonResponse
    {
        $data = $this->check($request, ['actions' => ['present', 'array']] + Rules::action('actions.*'));
        $this->store->upsert('actions', $data['actions']);

        return $this->done();
    }

    public function putContracts(Request $request): JsonResponse
    {
        $data = $this->check($request, ['contracts' => ['present', 'array']] + Rules::contract('contracts.*'));
        $this->store->upsert('contracts', $data['contracts']);

        return $this->done();
    }

    public function deleteMany(Request $request, string $kind): JsonResponse
    {
        $data = $this->check($request, ['ids' => ['present', 'array', 'max:5000'], 'ids.*' => ['string', 'max:64']]);
        $this->store->delete($kind, $data['ids']);

        return $this->done();
    }

    public function putReview(Request $request, string $id): JsonResponse
    {
        $data = $this->check($request, Rules::review(''));
        abort_unless($data['id'] === $id, 422, 'The review identifier does not match the address.');
        $this->store->upsert('reviews', [$data]);

        return $this->done();
    }

    public function putView(Request $request, string $id): JsonResponse
    {
        $data = $this->check($request, Rules::view(''));
        abort_unless($data['id'] === $id, 422, 'The view identifier does not match the address.');
        $this->store->upsert('views', [$data]);

        return $this->done();
    }

    public function deleteOne(string $kind, string $id): JsonResponse
    {
        $this->store->delete($kind, [$id]);

        return $this->done();
    }

    public function saveRefs(Request $request): JsonResponse
    {
        $this->store->saveSetting('refs', $this->check($request, Rules::refs('')));

        return $this->done();
    }

    public function saveSettings(Request $request): JsonResponse
    {
        $this->store->saveSetting('settings', $this->check($request, Rules::settings('')));

        return $this->done();
    }

    /** Validates the JSON body and returns it. Fields that are not declared in the rules are dropped. */
    private function check(Request $request, array $rules): array
    {
        $validator = Validator::make($request->json()->all(), $rules);
        if ($validator->fails()) {
            $first = $validator->errors()->keys()[0];
            throw ValidationException::withMessages([$first => "The server refused invalid data ({$first}: {$validator->errors()->first()}) Nothing was saved."]);
        }

        return $validator->validated();
    }

    /** A restored data set must not reference items that are not in it. */
    private function orphans(array &$data): void
    {
        $ids = array_flip(array_column($data['items'], 'id'));
        foreach (['journal', 'actions'] as $kind) {
            $data[$kind] = array_values(array_filter($data[$kind], fn ($r) => isset($ids[$r['itemId']])));
        }
        $data['views'] ??= [];
        $data['contracts'] ??= [];
    }

    private function done(): JsonResponse
    {
        return response()->json(['ok' => true]);
    }
}
