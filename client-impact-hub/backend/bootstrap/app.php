<?php

use App\Http\Middleware\SecurityHeaders;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Deployed behind a reverse proxy (Traefik on Dokploy) that terminates HTTPS.
        $middleware->trustProxies(at: '*');
        $middleware->append(SecurityHeaders::class);
        // The API stores text exactly as typed: no trimming, and empty strings stay empty strings.
        $middleware->trimStrings(except: [fn (Request $request) => $request->is('api/*')]);
        $middleware->convertEmptyStringsToNull(except: [fn (Request $request) => $request->is('api/*')]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        // The front end shows `error` as is: every API failure says what happened and that nothing was saved.
        $exceptions->render(function (Throwable $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }
            if ($e instanceof ValidationException) {
                return response()->json(['error' => collect($e->errors())->flatten()->first()], 422);
            }
            if ($e instanceof TokenMismatchException) {
                return response()->json(['error' => 'Your session has expired. Reload the page and sign in again.'], 419);
            }
            if ($e instanceof QueryException) {
                report($e);
                $message = match ($e->getCode()) {
                    '23503' => 'This item no longer exists: a colleague may have deleted it. Reload the page. Nothing was saved.',
                    '23505' => 'Another item already uses this reference number. Reload the page and try again. Nothing was saved.',
                    default => 'The database refused the change. Nothing was saved.',
                };

                return response()->json(['error' => $message], 409);
            }
            if ($e instanceof HttpExceptionInterface) {
                $status = $e->getStatusCode();
                $message = match (true) {
                    $status === 429 => 'Too many attempts. Wait ten minutes and try again.',
                    $status === 404 => 'Not found.',
                    $status === 413 => 'The request is too large.',
                    default => $e->getMessage() ?: 'The request could not be processed.',
                };

                return response()->json(['error' => $message], $status);
            }

            return null;
        });
    })->create();
