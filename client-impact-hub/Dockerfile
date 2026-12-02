# syntax=docker/dockerfile:1
# Client Impact Hub : front React (fichier unique) + back Laravel sur PostgreSQL.
# Contexte de build : le dossier client-impact-hub.

# ---- Front : construit le fichier unique et le dépose dans backend/resources/spa ----
FROM node:22-slim AS front
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- Dépendances PHP ----
FROM composer:2 AS vendor
WORKDIR /app
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-interaction --prefer-dist --optimize-autoloader --ignore-platform-reqs

# ---- Application ----
FROM php:8.3-apache AS runner
RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev \
    && docker-php-ext-install pdo_pgsql opcache \
    && rm -rf /var/lib/apt/lists/* \
    && a2enmod rewrite headers \
    && sed -ri 's!/var/www/html!/var/www/html/public!g' /etc/apache2/sites-available/000-default.conf /etc/apache2/apache2.conf \
    && sed -ri 's!AllowOverride None!AllowOverride All!g' /etc/apache2/apache2.conf \
    && { echo 'post_max_size=32M'; echo 'memory_limit=256M'; echo 'expose_php=Off'; echo 'opcache.enable=1'; echo 'opcache.validate_timestamps=0'; } > /usr/local/etc/php/conf.d/hub.ini
WORKDIR /var/www/html
COPY backend/ ./
COPY --from=vendor /app/vendor ./vendor
COPY --from=front /app/backend/resources/spa ./resources/spa
RUN php artisan package:discover --ansi \
    && chown -R www-data:www-data storage bootstrap/cache \
    && chmod +x docker-entrypoint.sh
ENV APP_ENV=production APP_DEBUG=false LOG_CHANNEL=stderr
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD php -r "exit(@file_get_contents('http://127.0.0.1/api/health') ? 0 : 1);"
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["apache2-foreground"]
