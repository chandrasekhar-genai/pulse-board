{{- define "kafka-forwarder.fullname" -}}
{{- printf "%s-%s" .Release.Name "kafka-forwarder" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "kafka-forwarder.labels" -}}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{ include "kafka-forwarder.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{- define "kafka-forwarder.selectorLabels" -}}
app.kubernetes.io/name: kafka-forwarder
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "kafka-forwarder.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "kafka-forwarder.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}
