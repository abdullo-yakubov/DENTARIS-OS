# DENTALIS OS single-image build: React SPA is served by the API from wwwroot (same origin, so cookies + CSRF just work).
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY Directory.Build.props Dentalis.slnx ./
COPY src/ src/
RUN dotnet publish src/Dentalis.Api/Dentalis.Api.csproj -c Release -o /out -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS run
WORKDIR /app
COPY --from=api /out ./
COPY --from=web /web/dist ./wwwroot
ENV ASPNETCORE_URLS=http://+:8080 DOTNET_EOL_NOLOGO=1 Storage__Root=/data/files
RUN mkdir -p /data/files && chown -R $APP_UID /data
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Dentalis.Api.dll"]
