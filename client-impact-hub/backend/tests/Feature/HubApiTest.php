<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class HubApiTest extends TestCase
{
    use RefreshDatabase;

    private function demo(): array
    {
        return json_decode(file_get_contents(base_path('tests/Fixtures/demo.json')), true);
    }

    private function user(): User
    {
        return User::create(['name' => 'Louise Kanza', 'email' => 'louise@example.com', 'password' => 'a-long-password']);
    }

    public function test_health_is_public_but_data_requires_a_session(): void
    {
        $this->getJson('/api/health')->assertOk()->assertJson(['app' => 'client-impact-hub']);
        $this->getJson('/api/session')->assertOk()->assertJson(['authenticated' => false, 'user' => null]);
        $this->getJson('/api/data')->assertStatus(401)->assertJson(['error' => 'Sign in to continue.']);
        $this->postJson('/api/items', ['items' => []])->assertStatus(401);
        $this->putJson('/api/data', $this->demo())->assertStatus(401);
    }

    public function test_sign_in_rejects_wrong_credentials_and_opens_a_session(): void
    {
        $this->user();
        $this->postJson('/api/login', ['email' => 'louise@example.com', 'password' => 'nope'])->assertStatus(401)->assertJsonStructure(['error']);
        $this->postJson('/api/login', ['email' => ' Louise@Example.com ', 'password' => 'a-long-password'])
            ->assertOk()->assertJson(['authenticated' => true, 'user' => ['name' => 'Louise Kanza']]);
        $this->getJson('/api/data')->assertOk();
        $this->postJson('/api/logout')->assertOk();
        $this->getJson('/api/data')->assertStatus(401);
    }

    public function test_sign_in_is_throttled(): void
    {
        $this->user();
        for ($i = 0; $i < 8; $i++) {
            $this->postJson('/api/login', ['email' => 'louise@example.com', 'password' => 'nope'])->assertStatus(401);
        }
        $this->postJson('/api/login', ['email' => 'louise@example.com', 'password' => 'a-long-password'])->assertStatus(429)->assertJsonStructure(['error']);
    }

    public function test_a_full_data_set_round_trips_without_loss(): void
    {
        $demo = $this->demo();
        $this->actingAs($this->user());
        $this->putJson('/api/data', $demo)->assertOk();
        $loaded = $this->getJson('/api/data')->assertOk()->json();

        $byId = fn (array $rows) => collect($rows)->sortBy('id')->values()->all();
        foreach (['items', 'journal', 'actions', 'reviews', 'contracts'] as $kind) {
            $this->assertEquals($byId($demo[$kind]), $byId($loaded[$kind]), "$kind differ after a round trip");
        }
        $this->assertEquals($demo['refs'], $loaded['refs']);
        $this->assertEquals($demo['settings'], $loaded['settings']);
        $this->assertDatabaseCount('items', count($demo['items']));
    }

    public function test_items_are_updated_in_place_and_deletion_cascades(): void
    {
        $demo = $this->demo();
        $this->actingAs($this->user());
        $this->putJson('/api/data', $demo)->assertOk();

        $item = $demo['items'][0];
        $item['priority'] = 'Medium';
        $item['clients'] = ['Aurelis Télécom'];
        $item['clientScope'] = 'Named clients';
        $this->postJson('/api/items', ['items' => [$item]])->assertOk();
        $this->assertDatabaseHas('items', ['id' => $item['id'], 'priority' => 'Medium']);
        $this->assertDatabaseCount('items', count($demo['items']));

        $this->postJson('/api/journal', ['journal' => [['id' => 'j-new', 'itemId' => $item['id'], 'date' => '2026-12-02', 'kind' => 'Update', 'text' => 'Fix validated.', 'author' => 'Louise Kanza']]])->assertOk();
        $this->assertDatabaseHas('journal_entries', ['id' => 'j-new', 'author' => 'Louise Kanza']);

        $this->postJson('/api/items/delete', ['ids' => [$item['id']]])->assertOk();
        $this->assertDatabaseMissing('items', ['id' => $item['id']]);
        $this->assertDatabaseMissing('journal_entries', ['item_id' => $item['id']]);
        $this->assertDatabaseMissing('actions', ['item_id' => $item['id']]);
    }

    public function test_invalid_data_is_refused_and_nothing_is_saved(): void
    {
        $demo = $this->demo();
        $this->actingAs($this->user());
        $this->putJson('/api/data', $demo)->assertOk();

        $bad = $demo['items'][0];
        $bad['stage'] = 'Not a stage';
        $this->postJson('/api/items', ['items' => [$bad]])->assertStatus(422)->assertJsonPath('error', fn ($e) => str_contains($e, 'Nothing was saved'));

        $bad = $demo['items'][1];
        $bad['priority'] = 'Urgent';
        $this->postJson('/api/items', ['items' => [$demo['items'][0], $bad]])->assertStatus(422);
        $this->assertDatabaseHas('items', ['id' => $demo['items'][1]['id'], 'priority' => $demo['items'][1]['priority']]);

        // A journal entry for an item that does not exist is reported clearly.
        $this->postJson('/api/journal', ['journal' => [['id' => 'j-x', 'itemId' => 'missing', 'date' => '2026-12-02', 'kind' => 'Update', 'text' => 'x']]])
            ->assertStatus(409)->assertJsonPath('error', fn ($e) => str_contains($e, 'no longer exists'));

        // A second item with a reference already in use is refused.
        $dup = $demo['items'][2];
        $dup['id'] = 'another-id';
        $this->postJson('/api/items', ['items' => [$dup]])->assertStatus(409);
    }

    public function test_reviews_views_and_settings(): void
    {
        $demo = $this->demo();
        $this->actingAs($this->user());
        $this->putJson('/api/data', $demo)->assertOk();

        $review = $demo['reviews'][0];
        $review['managementActions'] = ['Confirm owners.', 'Escalate SWIFT.'];
        $this->putJson('/api/reviews/'.$review['id'], $review)->assertOk();
        $this->putJson('/api/reviews/other-id', $review)->assertStatus(422);
        $this->deleteJson('/api/reviews/'.$demo['reviews'][1]['id'])->assertOk();

        $this->putJson('/api/views/v1', ['id' => 'v1', 'name' => 'IT escalations', 'mode' => 'table', 'filters' => ['team' => 'IT', 'status' => 'All open']])->assertOk();
        $this->putJson('/api/views/v2', ['id' => 'v2', 'name' => 'Everything', 'mode' => 'status', 'filters' => []])->assertOk();
        $settings = ['bankName' => '', 'roleLabel' => 'Product and sales quality', 'roleSubLabel' => 'Cash Management', 'staleDays' => 21];
        $this->putJson('/api/settings', $settings)->assertOk();
        $this->putJson('/api/settings', ['staleDays' => 0] + $settings)->assertStatus(422);
        $refs = $demo['refs'];
        $refs['teams'][] = 'Compliance';
        $this->putJson('/api/refs', $refs)->assertOk();

        $loaded = $this->getJson('/api/data')->json();
        $this->assertCount(2, $loaded['reviews']);
        $this->assertSame(['Confirm owners.', 'Escalate SWIFT.'], collect($loaded['reviews'])->firstWhere('id', $review['id'])['managementActions']);
        $this->assertEquals(['team' => 'IT', 'status' => 'All open'], collect($loaded['views'])->firstWhere('id', 'v1')['filters']);
        $this->assertSame(21, $loaded['settings']['staleDays']);
        $this->assertSame('', $loaded['settings']['bankName']);
        $this->assertContains('Compliance', $loaded['refs']['teams']);
        $this->assertStringContainsString('"filters":{}', $this->getJson('/api/data')->getContent());
    }

    public function test_contracts_are_stored_updated_validated_and_deleted(): void
    {
        $demo = $this->demo();
        $this->actingAs($this->user());
        $this->putJson('/api/data', $demo)->assertOk();
        $this->assertDatabaseCount('contracts', count($demo['contracts']));

        $contract = $demo['contracts'][1];
        $contract['steps']['legal'] = ['state' => 'Cleared', 'date' => '2026-12-05', 'note' => 'Avis favorable.'];
        $contract['status'] = 'Contract validated';
        unset($contract['routing']);
        $this->postJson('/api/contracts', ['contracts' => [$contract]])->assertOk();
        $loaded = collect($this->getJson('/api/data')->json('contracts'))->firstWhere('id', $contract['id']);
        $this->assertSame('Contract validated', $loaded['status']);
        $this->assertArrayNotHasKey('routing', $loaded);
        $this->assertSame('Compliance → Legal', collect($this->getJson('/api/data')->json('contracts'))->firstWhere('client', 'Transports Mbila')['routing']);
        $this->assertEquals(['state' => 'Cleared', 'date' => '2026-12-05', 'note' => 'Avis favorable.'], $loaded['steps']['legal']);
        $this->assertDatabaseCount('contracts', count($demo['contracts']));

        $bad = $contract;
        $bad['steps']['risk']['state'] = 'Maybe';
        $this->postJson('/api/contracts', ['contracts' => [$bad]])->assertStatus(422);
        unset($bad['steps']['risk']);
        $this->postJson('/api/contracts', ['contracts' => [$bad]])->assertStatus(422);

        $this->postJson('/api/contracts/delete', ['ids' => [$contract['id']]])->assertOk();
        $this->assertDatabaseMissing('contracts', ['id' => $contract['id']]);
        $this->assertDatabaseCount('items', count($demo['items']));
    }

    public function test_a_data_set_from_before_the_contracts_module_is_still_accepted(): void
    {
        $demo = $this->demo();
        unset($demo['contracts'], $demo['refs']['provinces'], $demo['refs']['contractStatuses']);
        $this->actingAs($this->user());
        $this->putJson('/api/data', $demo)->assertOk();
        $loaded = $this->getJson('/api/data')->json();
        $this->assertSame([], $loaded['contracts']);
        $this->assertContains('Kinshasa', $loaded['refs']['provinces']);
        $this->assertContains('Contract validated', $loaded['refs']['contractStatuses']);
    }

    public function test_the_front_end_is_served_with_security_headers(): void
    {
        $response = $this->get('/');
        $response->assertOk()->assertHeader('X-Frame-Options', 'DENY');
        $this->assertStringContainsString("default-src 'self'", $response->headers->get('Content-Security-Policy'));
    }
}
