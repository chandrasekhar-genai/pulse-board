{{- define "postgres-cluster.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "postgres-cluster.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name (include "postgres-cluster.name" .) | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}

{{- define "postgres-cluster.labels" -}}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
app.kubernetes.io/name: {{ include "postgres-cluster.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/* Primary (writer) connection string */}}
{{- define "postgres-cluster.primaryDSN" -}}
postgresql://{{ .Values.auth.username }}:{{ .Values.auth.password }}@{{ include "postgres-cluster.fullname" . }}-primary:5432/{{ .Values.auth.database }}?sslmode=require
{{- end }}

{{/* Replica (reader) connection string */}}
{{- define "postgres-cluster.replicaDSN" -}}
postgresql://{{ .Values.auth.username }}:{{ .Values.auth.password }}@{{ include "postgres-cluster.fullname" . }}-replica:5432/{{ .Values.auth.database }}?sslmode=require
{{- end }}

{{/* PgBouncer pooled connection string */}}
{{- define "postgres-cluster.pooledDSN" -}}
postgresql://{{ .Values.auth.username }}:{{ .Values.auth.password }}@{{ include "postgres-cluster.fullname" . }}-pgbouncer:5432/{{ .Values.auth.database }}
{{- end }}

{{/* Secret name */}}
{{- define "postgres-cluster.secretName" -}}
{{- if .Values.auth.existingSecret }}
{{- .Values.auth.existingSecret }}
{{- else }}
{{- include "postgres-cluster.fullname" . }}-credentials
{{- end }}
{{- end }}
