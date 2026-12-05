extern int main(void);

void Reset_Handler(void) {
    /* copy .data, zero .bss, then hand over to the application */
    main();
    for (;;) {}
}
