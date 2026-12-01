param location string = resourceGroup().location
param runtimeName string = 'id-karaoke-realtime'
param storageName string = 'stkaraokeweufreek'
param artifactName string
@secure()
param relaySecret string

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' existing = {
  name: storageName
}

resource runtime 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' existing = {
  name: runtimeName
}

resource environment 'Microsoft.App/managedEnvironments@2025-01-01' = {
  name: 'cae-karaoke-realtime'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'none'
    }
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

resource relay 'Microsoft.App/containerApps@2025-01-01' = {
  name: 'ca-karaoke-realtime'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${runtime.id}': {}
    }
  }
  properties: {
    environmentId: environment.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false
      }
      secrets: [
        { name: 'relay-secret', value: relaySecret }
      ]
    }
    template: {
      containers: [
        {
          name: 'relay'
          image: 'docker.io/library/node:22-bookworm-slim'
          command: ['node']
          args: ['-e', loadTextContent('bootstrap.cjs')]
          resources: { cpu: json('0.25'), memory: '0.5Gi' }
          env: [
            { name: 'AZURE_CLIENT_ID', value: runtime.properties.clientId }
            { name: 'KARAOKE_ARTIFACT_URL', value: '${storage.properties.primaryEndpoints.blob}karaoke-realtime/${artifactName}' }
            { name: 'KARAOKE_TABLE_ENDPOINT', value: storage.properties.primaryEndpoints.table }
            { name: 'KARAOKE_WEB_ORIGIN', value: 'https://karaoke.freekbos.de' }
            { name: 'KARAOKE_REALTIME_SECRET', secretRef: 'relay-secret' }
          ]
          probes: [
            {
              type: 'Startup'
              httpGet: { path: '/health', port: 8080 }
              periodSeconds: 2
              failureThreshold: 40
            }
            {
              type: 'Readiness'
              httpGet: { path: '/health', port: 8080 }
              periodSeconds: 5
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 1
        rules: [
          { name: 'http', http: { metadata: { concurrentRequests: '10' } } }
        ]
      }
    }
  }
}

output relayUrl string = 'https://${relay.properties.configuration.ingress.fqdn}'
