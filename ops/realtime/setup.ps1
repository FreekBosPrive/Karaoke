$ErrorActionPreference = 'Stop'

function Invoke-Az {
    az @args
    if ($LASTEXITCODE -ne 0) { throw 'Azure CLI command failed.' }
}

$group = 'rg-karaoke-weu'
$storage = 'stkaraokeweufreek'
$container = 'karaoke-realtime'
$identity = 'id-karaoke-realtime'
$cicd = 'id-karaoke-github'
$account = Invoke-Az account show --output json | ConvertFrom-Json
$groupId = Invoke-Az group show --name $group --query id --output tsv
$storageId = Invoke-Az storage account show --name $storage --resource-group $group --query id --output tsv

Invoke-Az provider register --namespace Microsoft.App --wait --output none
Invoke-Az provider register --namespace Microsoft.ManagedIdentity --wait --output none
Invoke-Az storage container-rm create --name $container --storage-account $storage --resource-group $group --output none
$runtime = Invoke-Az identity create --name $identity --resource-group $group --location westeurope --output json | ConvertFrom-Json
$deployer = Invoke-Az identity create --name $cicd --resource-group $group --location westeurope --output json | ConvertFrom-Json
Invoke-Az identity federated-credential create --name github-main --identity-name $cicd --resource-group $group --issuer 'https://token.actions.githubusercontent.com' --subject 'repo:FreekBosPrive@111120299/Karaoke@1478089167:ref:refs/heads/main' --audiences 'api://AzureADTokenExchange' --output none

$blobScope = "$storageId/blobServices/default/containers/$container"
$tableScope = "$storageId/tableServices/default/tables/karaokepresence"
Invoke-Az role assignment create --role Contributor --assignee-object-id $deployer.principalId --assignee-principal-type ServicePrincipal --scope $groupId --output none
Invoke-Az role assignment create --role 'Storage Blob Data Contributor' --assignee-object-id $deployer.principalId --assignee-principal-type ServicePrincipal --scope $blobScope --output none
Invoke-Az role assignment create --role 'Storage Blob Data Reader' --assignee-object-id $runtime.principalId --assignee-principal-type ServicePrincipal --scope $blobScope --output none
Invoke-Az role assignment create --role 'Storage Table Data Contributor' --assignee-object-id $runtime.principalId --assignee-principal-type ServicePrincipal --scope $tableScope --output none
Invoke-Az storage table create --account-name $storage --name KaraokeCatalog --auth-mode login --output none
Invoke-Az role assignment create --role 'Storage Table Data Reader' --assignee-object-id $runtime.principalId --assignee-principal-type ServicePrincipal --scope "$storageId/tableServices/default/tables/KaraokeCatalog" --output none

[ordered]@{
    KARAOKE_AZURE_CLIENT_ID = $deployer.clientId
    KARAOKE_AZURE_TENANT_ID = $account.tenantId
    KARAOKE_AZURE_SUBSCRIPTION_ID = $account.id
} | ConvertTo-Json
