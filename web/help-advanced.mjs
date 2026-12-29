export const licenseExercise={
ru:["Учебный калькулятор потребности в лицензиях","Введите количество закупленных лицензий, максимальную наблюдаемую одновременную нагрузку, расчётный прогноз и длительность использования. Если годовой максимум ниже 50% закупленного количества, учебное правило для ТП показывает максимум +5%, округлённый вверх до целой лицензии. Дополнительная закупка = max(0, прогноз − закуплено). Аренда рекомендуется, если использование длилось менее 30 календарных дней. Это учебная оценка, не автоматическое договорное решение."],
en:["License demand learning calculator","Enter purchased seats, observed annual peak, forecast and usage duration. If annual maximum is below 50% of purchased seats, the learning rule for support shows peak +5%, rounded up to a whole seat. Additional purchase = max(0, forecast − purchased). Rental is recommended when usage lasted fewer than 30 calendar days. This is a learning estimate, not a contractual decision."]
};
export const kpiFormulaNotes=[
["Каталог: COUNT(*) или COUNT(DISTINCT productId, version) в зависимости от карточки.","Catalog: COUNT(*) or distinct productId/version depending on card."],
["Пользователи: COUNT(DISTINCT user) среди положительных наблюдений.","Users: COUNT(DISTINCT user) among positive observations."],
["Компьютеры: COUNT(DISTINCT device) среди положительных наблюдений.","Devices: COUNT(DISTINCT device) among positive observations."],
["Часы: SUM(deviceMinutes) / 60.","Hours: SUM(deviceMinutes) / 60."],
["Среднее ПО на пользователя: SUM(distinctSoftwarePerActiveUserSlot) / activeUserSlots.","Mean software per user: SUM(distinctSoftwarePerActiveUserSlot) / activeUserSlots."],
["Пик пользователей: MAX(dailyDistinctUsers).","Peak users: MAX(dailyDistinctUsers)."],
["Пик ПК: MAX(dailyDistinctDevices).","Peak devices: MAX(dailyDistinctDevices)."],
["Расчётные часы пика: MAX(dailyPositiveRows) / 12.","Estimated peak hours: MAX(dailyPositiveRows) / 12."],
["Среднее ПО на ПК: SUM(distinctSoftwarePerActiveDeviceSlot) / activeDeviceSlots.","Mean software per device: SUM(distinctSoftwarePerActiveDeviceSlot) / activeDeviceSlots."],
["Минимум пользователей: MIN(dailyDistinctUsers) по наблюдаемым будням.","Minimum users: MIN(dailyDistinctUsers) on observed weekdays."],
["Минимум ПК: MIN(dailyDistinctDevices) по наблюдаемым будням.","Minimum devices: MIN(dailyDistinctDevices) on observed weekdays."],
["Минимальные расчётные часы: MIN(dailyPositiveRows) / 12 по будням.","Minimum estimated hours: MIN(dailyPositiveRows) / 12 on weekdays."],
["Без наблюдений: COUNT(catalogProduct WHERE no positive observation).","No observations: COUNT(catalogProduct WHERE no positive observation)."],
["Редко активные: COUNT(directoryUser WHERE activeObservedDays / closedObservedDays < 0.20).","Rarely active: COUNT(directoryUser WHERE activeObservedDays / closedObservedDays < 0.20)."],
["CAD пик: MAX(dailyDistinctCADDevices).","CAD peak: MAX(dailyDistinctCADDevices)."],
["CAD часы/ПК-день: SUM(CADPositiveRows)/12 / SUM(dailyDistinctCADDevices).","CAD hours/device-day: SUM(CADPositiveRows)/12 / SUM(dailyDistinctCADDevices)."],
["Максимум ПО одновременно: MAX(distinctSoftwarePerObservationSlot).","Concurrent software peak: MAX(distinctSoftwarePerObservationSlot)."],
["Пик пользователей одновременно: MAX(distinctUsersPerObservationSlot).","Concurrent users peak: MAX(distinctUsersPerObservationSlot)."],
["SPI пик: MAX(dailyDistinctSPIDevices).","SPI peak: MAX(dailyDistinctSPIDevices)."],
["SPI часы/ПК-день: SUM(SPIPositiveRows)/12 / SUM(dailyDistinctSPIDevices).","SPI hours/device-day: SUM(SPIPositiveRows)/12 / SUM(dailyDistinctSPIDevices)."],
["ПО на пользователя: MAX(distinctSoftwarePerUserSlot).","Software per user: MAX(distinctSoftwarePerUserSlot)."],
["Ежедневно активные: COUNT(directoryUser WHERE activeEveryObservedClosedDay).","Daily active: COUNT(directoryUser WHERE activeEveryObservedClosedDay)."],
["P&ID пик: MAX(dailyDistinctPIDDevices).","P&ID peak: MAX(dailyDistinctPIDDevices)."],
["P&ID часы/ПК-день: SUM(PIDPositiveRows)/12 / SUM(dailyDistinctPIDDevices).","P&ID hours/device-day: SUM(PIDPositiveRows)/12 / SUM(dailyDistinctPIDDevices)."]
];
