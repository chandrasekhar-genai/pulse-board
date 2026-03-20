{{/*
Expand the name of the chart.
*/}}
{{- define "kafka-cluster.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "kafka-cluster.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{- define "kafka-cluster.labels" -}}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
app.kubernetes.io/name: {{ include "kafka-cluster.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{- define "kafka-cluster.zookeeperConnect" -}}
{{- $name := include "kafka-cluster.fullname" . -}}
{{- $ns   := .Release.Namespace -}}
{{- range $i := until (int .Values.zookeeper.replicaCount) -}}
{{- if $i }},{{ end -}}
{{- printf "%s-zookeeper-%d.%s-zookeeper-headless.%s.svc.cluster.local:2181" $name $i $name $ns -}}
{{- end -}}
{{- end }}

{{- define "kafka-cluster.bootstrapServers" -}}
{{- $name := include "kafka-cluster.fullname" . -}}
{{- $ns   := .Release.Namespace -}}
{{- range $i := until (int .Values.kafka.replicaCount) -}}
{{- if $i }},{{ end -}}
{{- printf "%s-kafka-%d.%s-kafka-headless.%s.svc.cluster.local:9092" $name $i $name $ns -}}
{{- end -}}
{{- end }}
