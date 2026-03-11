<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

defineProps<{
  data: ChartData<'bar'>
  options: ChartOptions<'bar'>
}>()
</script>

<template>
  <Bar :data="data" :options="options" />
</template>
