<#
.SYNOPSIS
    Prepara o ambiente local do App do Assinante do zero.
.DESCRIPTION
    Confere pré-requisitos, gera o .env com chaves fortes, sobe a infra do docker-compose
    e espera tudo ficar saudável. Pode rodar quantas vezes quiser — não sobrescreve
    um .env existente.
.EXAMPLE
    .\scripts\bootstrap.ps1
    .\scripts\bootstrap.ps1 -ComDados     # já aplica migrations e seed
#>
[CmdletBinding()]
param(
    [switch]$ComDados
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

function Escrever($texto, $cor = 'White') { Write-Host $texto -ForegroundColor $cor }
function Ok($texto)    { Escrever "  [ok]    $texto" 'Green' }
function Aviso($texto) { Escrever "  [aviso] $texto" 'Yellow' }
function Erro($texto)  { Escrever "  [erro]  $texto" 'Red' }

Escrever ""
Escrever "App do Assinante - UpDown Internet" 'Cyan'
Escrever "Preparando ambiente local" 'Cyan'
Escrever ""

# ---------------------------------------------------------------- pré-requisitos
Escrever "1. Pre-requisitos"

$faltando = @()

function Conferir($nome, $comando, $minimo) {
    $encontrado = Get-Command $comando -ErrorAction SilentlyContinue
    if ($null -eq $encontrado) {
        Erro "$nome nao encontrado"
        return $false
    }
    $versao = (& $comando --version 2>&1 | Select-Object -First 1)
    Ok "$nome $versao"
    return $true
}

if (-not (Conferir 'Node'   'node'   '20')) { $faltando += 'Node 20+ (https://nodejs.org)' }
if (-not (Conferir 'Docker' 'docker' '24')) { $faltando += 'Docker Desktop' }

$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
if ($null -eq $pnpm) {
    Aviso "pnpm nao encontrado - instalando via corepack"
    corepack enable
    corepack prepare pnpm@latest --activate
    if ($?) { Ok "pnpm instalado" } else { $faltando += 'pnpm (npm i -g pnpm)' }
} else {
    Ok "pnpm $(pnpm --version)"
}

$flutter = Get-Command flutter -ErrorAction SilentlyContinue
if ($null -eq $flutter) {
    Aviso "Flutter nao encontrado - so e necessario a partir da sessao 3"
} else {
    Ok "Flutter presente"
}

if ($faltando.Count -gt 0) {
    Escrever ""
    Erro "Instale antes de continuar:"
    $faltando | ForEach-Object { Escrever "    - $_" 'Red' }
    exit 1
}

# ---------------------------------------------------------------- .env
Escrever ""
Escrever "2. Configuracao"

$envPath = Join-Path $raiz '.env'
if (Test-Path $envPath) {
    Ok ".env ja existe - preservado"
} else {
    if (-not (Test-Path (Join-Path $raiz '.env.example'))) {
        Erro ".env.example nao encontrado"
        exit 1
    }

    function NovaChave {
        $bytes = New-Object byte[] 32
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        $rng.GetBytes($bytes)
        return [Convert]::ToBase64String($bytes)
    }

    $conteudo = Get-Content (Join-Path $raiz '.env.example') -Raw
    $conteudo = $conteudo -replace 'FIELD_ENCRYPTION_KEY=.*', "FIELD_ENCRYPTION_KEY=$(NovaChave)"
    $conteudo = $conteudo -replace 'DOC_HASH_PEPPER=.*',      "DOC_HASH_PEPPER=$(NovaChave)"
    $conteudo = $conteudo -replace 'JWT_SECRET=.*',           "JWT_SECRET=$(NovaChave)"

    # A API conecta pelo papel restrito updown_app, sujeito a RLS (§6.2 do plano).
    # A senha aparece em duas variaveis e tem que ser a MESMA nas duas.
    $senhaApp = ((NovaChave) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
    $conteudo = $conteudo -replace 'APP_DB_PASSWORD=.*', "APP_DB_PASSWORD=$senhaApp"
    $conteudo = $conteudo -replace 'DATABASE_URL_APP=.*', "DATABASE_URL_APP=postgresql://updown_app:$senhaApp@localhost:5432/updown?schema=public"
    Set-Content -Path $envPath -Value $conteudo -Encoding utf8 -NoNewline

    Ok ".env criado com chaves geradas localmente"
    Aviso "Guarde FIELD_ENCRYPTION_KEY: sem ela o documento cifrado no banco e irrecuperavel"
}

# ---------------------------------------------------------------- infra
Escrever ""
Escrever "3. Infraestrutura (docker compose)"

docker compose up -d
if (-not $?) {
    Erro "docker compose falhou - o Docker Desktop esta rodando?"
    exit 1
}

Escrever "  aguardando servicos ficarem saudaveis..."
$limite = (Get-Date).AddMinutes(3)
$pronto = $false
while ((Get-Date) -lt $limite) {
    $estado = docker compose ps --format json 2>$null
    if ($LASTEXITCODE -eq 0 -and $estado) {
        $naoSaudavel = $estado | Select-String -Pattern 'starting|unhealthy' -Quiet
        if (-not $naoSaudavel) { $pronto = $true; break }
    }
    Start-Sleep -Seconds 3
}

if ($pronto) {
    Ok "Postgres  localhost:5432"
    Ok "Redis     localhost:6379"
    Ok "MinIO     localhost:9000 (console http://localhost:9001)"
    Ok "Mailpit   http://localhost:8025"
} else {
    Aviso "Servicos demoraram a subir. Verifique com: docker compose ps"
}

# ---------------------------------------------------------------- dependências
Escrever ""
Escrever "4. Dependencias"

if (Test-Path (Join-Path $raiz 'package.json')) {
    pnpm install
    if ($?) { Ok "pacotes instalados" } else { Erro "pnpm install falhou"; exit 1 }

    if ($ComDados) {
        Escrever ""
        Escrever "5. Banco"
        pnpm db:migrate
        if ($?) { Ok "migrations aplicadas" } else { Erro "migrations falharam"; exit 1 }
        pnpm db:seed
        if ($?) { Ok "dados de demonstracao carregados" } else { Erro "seed falhou"; exit 1 }
    }
} else {
    Aviso "package.json ainda nao existe - normal antes da sessao 1"
}

# ---------------------------------------------------------------- fim
Escrever ""
Escrever "Ambiente pronto." 'Green'
Escrever ""
Escrever "Proximo passo:" 'Cyan'
Escrever "  Abra o Claude Code nesta pasta e rode o comando da sessao:"
Escrever "    /sessao-1     (comece por aqui)"
Escrever ""
Escrever "  Plano completo:  docs/plano-de-acao.md"
Escrever "  Plano das 6:     docs/plano-6-sessoes.md"
Escrever "  Estado atual:    docs/PROGRESSO.md"
Escrever ""
