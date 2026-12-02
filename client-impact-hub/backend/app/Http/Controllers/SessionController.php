<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class SessionController extends Controller
{
    public function health(): JsonResponse
    {
        return response()->json(['app' => 'client-impact-hub', 'ok' => true]);
    }

    public function show(Request $request): JsonResponse
    {
        return $this->state($request);
    }

    public function store(Request $request): JsonResponse
    {
        $credentials = $request->validate(['email' => ['required', 'string', 'max:255'], 'password' => ['required', 'string', 'max:255']]);
        $credentials['email'] = mb_strtolower(trim($credentials['email']));
        if (! Auth::attempt($credentials)) {
            return response()->json(['error' => 'Wrong email or password. Check them and try again.'], 401);
        }
        $request->session()->regenerate();

        return $this->state($request);
    }

    public function destroy(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['authenticated' => false]);
    }

    private function state(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'authenticated' => (bool) $user,
            'user' => $user ? ['name' => $user->name, 'email' => $user->email] : null,
        ])->header('Cache-Control', 'no-store');
    }
}
