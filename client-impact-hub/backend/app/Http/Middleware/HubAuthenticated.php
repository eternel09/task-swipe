<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** API guard: answers 401 in JSON instead of redirecting to a login page. */
class HubAuthenticated
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()) {
            return response()->json(['error' => 'Sign in to continue.'], 401);
        }

        return $next($request);
    }
}
