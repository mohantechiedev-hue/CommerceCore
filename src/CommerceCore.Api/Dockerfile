# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# CommerceCore API - multi-stage container image
#
# Stage 1 (build)  : .NET 10 SDK, restores and publishes the API.
# Stage 2 (final)  : .NET 10 ASP.NET Core runtime, runs as a non-root user.
#
# The image contains NO secrets. The connection string, JWT signing key and
# optional admin-bootstrap credentials are supplied at run time through
# environment variables (see docker-compose.yml and .env.example).
# ---------------------------------------------------------------------------

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore first so the NuGet layer is cached while source changes.
COPY CommerceCore.Api.csproj ./
RUN dotnet restore CommerceCore.Api.csproj

# Copy the remaining source (bin/obj are excluded by .dockerignore) and publish.
COPY . .
RUN dotnet publish CommerceCore.Api.csproj \
        --configuration Release \
        --no-restore \
        --output /app/publish \
        /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

# curl is used by the container health check. It is small and keeps the
# health check independent of the application binaries.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# ASPNETCORE_ENVIRONMENT=Docker is what makes ASP.NET Core load
# appsettings.Docker.json in addition to appsettings.json. The file is NOT
# loaded automatically; the environment name selects it. A hosting platform
# such as Render sets ASPNETCORE_ENVIRONMENT=Production instead, which loads
# appsettings.Production.json (JSON console logging).
#
# Port binding:
#   local Docker Compose -> ASPNETCORE_URLS=http://+:5195 (set in compose)
#   Render                -> PORT=<port> (read by the API; default 10000)
#   plain `docker run`    -> falls back to http://+:5195 in the API
# The image deliberately does not hardcode ASPNETCORE_URLS, so a platform's
# PORT variable takes effect.
#
# Forwarded-header trust is NOT enabled here. The API trusts X-Forwarded-*
# only from explicitly configured proxy addresses/networks (for local Compose:
# Caddy's fixed address via ForwardedHeaders__KnownProxies__0). A platform edge
# header such as CF-Connecting-IP is used only when ClientIp__TrustedHeader is
# explicitly set.
ENV ASPNETCORE_ENVIRONMENT=Docker \
    DOTNET_NOLOGO=1 \
    DOTNET_CLI_TELEMETRY_OPTOUT=1

COPY --from=build /app/publish ./

# Product images and Data Protection keys are written to these folders.
# Compose mounts named volumes here, so the content survives container
# recreation. They are created and owned by the runtime user before the
# container drops privileges, because the process does not run as root and
# could not write to root-owned folders.
RUN mkdir -p /app/uploads /app/keys \
    && chown $APP_UID:$APP_UID /app/uploads /app/keys

# .NET 8+ images ship a non-root "app" user. APP_UID is defined by the image.
USER $APP_UID

EXPOSE 5195 10000

ENTRYPOINT ["dotnet", "CommerceCore.Api.dll"]
