<?php

use App\Http\Controllers\HubController;
use App\Http\Controllers\SessionController;
use App\Http\Middleware\HubAuthenticated;
use Illuminate\Support\Facades\Route;

// The React front end, built into one self-contained file (see ../scripts/postbuild.mjs).
Route::get('/', function () {
    $file = resource_path('spa/index.html');
    abort_unless(is_file($file), 503, 'The front end is not built yet. Run "npm run build" in client-impact-hub.');

    return response()->file($file, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-cache']);
});

Route::prefix('api')->group(function () {
    Route::get('health', [SessionController::class, 'health']);
    Route::get('session', [SessionController::class, 'show']);
    Route::post('login', [SessionController::class, 'store'])->middleware('throttle:8,10');
    Route::post('logout', [SessionController::class, 'destroy']);

    Route::middleware(HubAuthenticated::class)->group(function () {
        Route::get('data', [HubController::class, 'index']);
        Route::put('data', [HubController::class, 'replace']);
        Route::post('items', [HubController::class, 'putItems']);
        Route::post('journal', [HubController::class, 'putJournal']);
        Route::post('actions', [HubController::class, 'putActions']);
        Route::post('customers', [HubController::class, 'putCustomers']);
        Route::post('customers/delete', [HubController::class, 'deleteCustomers']);
        Route::post('contracts', [HubController::class, 'putContracts']);
        Route::post('{kind}/delete', [HubController::class, 'deleteMany'])->whereIn('kind', ['items', 'actions', 'contracts']);
        Route::put('reviews/{id}', [HubController::class, 'putReview']);
        Route::put('views/{id}', [HubController::class, 'putView']);
        Route::delete('{kind}/{id}', [HubController::class, 'deleteOne'])->whereIn('kind', ['reviews', 'views']);
        Route::put('refs', [HubController::class, 'saveRefs']);
        Route::put('settings', [HubController::class, 'saveSettings']);
    });
});
